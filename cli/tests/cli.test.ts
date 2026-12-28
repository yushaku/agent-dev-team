import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { env } from '../config/env.ts';
import { each, exec, scratch, team, test } from './fixture.ts';

const MATERIAL = '--material';
const NAME_RULE = 'NAME must match [A-Za-z0-9][A-Za-z0-9._-]*';
const run = (args: string[], at = scratch(), bin = team) => exec(bin, args, { cwd: at.repo, env: at.vars });

/** What a command's `--help` lacks: a summary, refusals, an example of itself, a brief on every flag and argument. */
function helpProblems(command: string, help: string) {
  return [
    ...(/^USAGE\n(?: {2}.*\n)+\n(?!Refused:|Example:)\S/.test(help) ? [] : [`${command}: no summary`]),
    ...(/\nRefused:\n {2}- \S/.test(help) ? [] : [`${command}: no refusals`]),
    ...(help.includes(`\nExample:\n  team ${command}`) ? [] : [`${command}: no example`]),
    ...help.split('\n').flatMap((l) => (/^\s+(?:\[?--[\w-]+\]?|arg\d|[A-Za-z|-]+)\s*$/.test(l) ? [`${command}: no brief: ${l.trim()}`] : [])),
  ];
}

/** Names under COMMANDS in a route map's help. */
const listedIn = (help: string) => (help.split('\nCOMMANDS\n')[1] ?? '').split('\n').flatMap((l) => /^ {2}([a-z-]+) /.exec(l)?.[1] ?? []);

/** A listed command whose line under COMMANDS has a name and nothing else has no brief. */
const unbriefed = (help: string) => (help.split('\nCOMMANDS\n')[1] ?? '').split('\n').flatMap((l) => /^ {2}([a-z-]+)\s*$/.exec(l)?.[1] ?? []);

test('every ported command declares a summary, flag help, refusals and an example', async () => {
  const ported = listedIn((await run(['--help'])).stdout);
  assert.ok(ported.includes('gate'));
  assert.deepEqual(unbriefed((await run(['--help'])).stdout), []);
  await each(ported, async (name) => {
    const help = (await run([name, '--help'])).stdout;
    assert.deepEqual(unbriefed(help), [], name);
    await each([name, ...listedIn(help).map((action) => `${name} ${action}`)], async (command) => {
      const { status, stdout } = await run([...command.split(' '), '--help']);
      assert.equal(status, 0, command);
      assert.deepEqual(helpProblems(command, stdout), [], command);
    });
  });
});

test('a command rendered without brief, summary, flag brief or refusals is reported', async () => {
  const render = async (...args: string[]) => (await run([join(import.meta.dirname, 'help-child.ts'), ...args], scratch(), process.execPath)).stdout;
  assert.deepEqual(unbriefed(await render('--help')), ['bad']);
  assert.deepEqual(helpProblems('bad', await render('bad', '--help')), ['bad: no summary', 'bad: no refusals', 'bad: no brief: [--a]']);
  assert.ok(helpProblems('other', await render('bad', '--help')).includes('other: no example'));
});

test('team --help lists every command, one line each', async () => {
  const { status, stdout } = await run(['--help']);
  assert.equal(status, 0);
  const listed = listedIn(stdout);
  const all =
    'init spec task dispatch start review fix rereview precheck accept gate finding status board read close retry pr-preflight verify solo submit agents whoami';
  assert.deepEqual(listed.toSorted(), all.split(' ').toSorted());
  assert.match(stdout, /\$TEAM_FEATURE, else the feature whose workspace/);
});

test('team gate --help shows flags, refusals and an example', async () => {
  const { status, stdout } = await run(['gate', '--help']);
  assert.equal(status, 0);
  for (const part of ['--material PATH', '--answer TEXT', 'Refused:', 'Example:', 'team gate open gate1']) {
    assert.ok(stdout.includes(part), part);
  }
});

test('a command --help prints its own block', async () => {
  const { status, stdout } = await run(['accept', '--help']);
  assert.equal(status, 0);
  assert.match(stdout, /accept \[feature\] \[--material PATH\]/);
  assert.doesNotMatch(stdout, /fix \[feature\]/);
});

test('an unknown flag of submit is refused with exit 1', async () => {
  const { status, stderr } = await run(['submit', '--bogus']);
  assert.equal(status, 1);
  assert.equal(stderr, 'team: submit: unknown --bogus\n');
});

test('an unknown command is refused with the command list', async () => {
  const { status, stderr } = await run(['bogus']);
  assert.equal(status, 2);
  assert.match(stderr, /^team: unknown command bogus\n[\s\S]*\n {2}gate /);
  assert.doesNotMatch(stderr, /Spec flags:/);
});

test('the shim works through a symlink on PATH', async () => {
  const at = scratch();
  const link = join(at.repo, 'team-link');
  symlinkSync(team, link);
  assert.equal((await run(['--help'], at, link)).status, 0);
});

test('an unknown flag or a flag given twice is refused by every gate action', async () => {
  const at = scratch();
  const state = readFileSync(join(at.feature, 'run.json'), 'utf8');
  const cases: [string[], string][] = [
    [['open', 'g', '--nope', 'x'], 'gate open: unknown --nope'],
    [['resolve', 'g', '-x'], `gate resolve: unknown -x; ${NAME_RULE}`],
    [['list', '--helpx'], 'gate list: unknown --helpx'],
    [['resolve', 'g', '--answer', 'a', '--answer', 'b'], 'gate resolve: --answer given twice'],
    [['--nope'], 'gate: unknown --nope (open|resolve|list)'],
    [['constructor'], 'gate: unknown constructor (open|resolve|list)'],
  ];
  await each(cases, async ([args, message]) => {
    const { status, stderr } = await run(['gate', ...args], at);
    assert.equal(status, 1, args.join(' '));
    assert.equal(stderr, `team: ${message}\n`);
  });
  assert.equal(readFileSync(join(at.feature, 'run.json'), 'utf8'), state);
  assert.ok(!existsSync(at.vars.MARKER));
});

test('a flag value that looks like a flag or spans lines is taken as the value', async () => {
  const at = scratch();
  await each(
    [
      ['a', '--help'],
      ['b', '-h'],
      ['c', '- one\n- two'],
    ] as const,
    async ([name, question]) => {
      const r = await run(['gate', 'open', name, MATERIAL, '--x=y', '--question', question], at);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /\(material --x=y\)/);
    },
  );
});

test('a feature before the action is taken, also for --help', async () => {
  assert.match((await run(['gate', 'x', 'open', '--help'])).stdout, /team gate open/);
  assert.match((await run(['gate', 'no-such-feature', 'open', '--help'])).stdout, /team gate open/);
});

/** A copy of the shim and the bundle only: no cli/, no node_modules. */
function bareCopy() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'team-ts-bare-')));
  mkdirSync(join(root, 'bin'));
  for (const file of ['team', 'team.mjs']) {
    copyFileSync(join(dirname(team), file), join(root, 'bin', file));
  }
  return { root, bin: join(root, 'bin/team') };
}

test('the shim and the bundle run without node_modules', async () => {
  const { status, stdout, stderr } = await run(['gate', '--help'], scratch(), bareCopy().bin);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /team gate open/);
});

test('the shim refuses a Node older than 24', async () => {
  const at = scratch();
  const { root, bin } = bareCopy();
  writeFileSync(join(root, 'node'), '#!/bin/sh\necho v22.11.0\n', { mode: 0o755 });
  const vars = { ...at.vars, PATH: `${root}:${env.PATH ?? ''}` };
  const { status, stderr } = await run(['--help'], { ...at, vars }, bin);
  assert.equal(status, 1);
  assert.equal(stderr, 'team: Node 24 or newer required, found v22.11.0\n');
});

test('a NAME that does not match the rule, or a one-letter unknown flag, touches neither Orca nor run.json', async () => {
  const at = scratch();
  await run(['gate', 'open', 'kept', MATERIAL, 'a'], at);
  const state = readFileSync(join(at.feature, 'run.json'), 'utf8');
  const calls = readFileSync(at.vars.MARKER, 'utf8');
  const cases = [
    ['open', MATERIAL, 'p', '--x'],
    ['open', '--x', MATERIAL, 'p'],
    ['open', '-qa', MATERIAL, 'p'],
    ['open', '_a', MATERIAL, 'p'],
    ['open', 'a b', MATERIAL, 'p'],
    ['open', 'two\nlines', MATERIAL, 'p'],
    ['resolve', '-qa', '--answer', 'y'],
    ['resolve', 'a b', '--answer', 'y'],
    ['resolve', '--x', '--answer', 'y'],
  ];
  await each(cases, async (args) => {
    const { status, stderr } = await run(['gate', ...args], at);
    assert.equal(status, 1, args.join(' '));
    assert.ok(stderr.includes(NAME_RULE), stderr);
  });
  assert.equal(readFileSync(join(at.feature, 'run.json'), 'utf8'), state);
  assert.equal(readFileSync(at.vars.MARKER, 'utf8'), calls);
});

test('an empty or multi-line value attached with = is read as the value', async () => {
  const at = scratch();
  assert.equal((await run(['gate', 'open', 'a', '--material=p', '--question='], at)).status, 0);
  assert.equal((await run(['gate', 'open', 'b', '--material=p', '--question=first\nsecond'], at)).status, 0);
  assert.equal((await run(['gate', 'open', 'c', MATERIAL, 'p', '--question=- one\n- two'], at)).status, 0);
  const calls = readFileSync(at.vars.MARKER, 'utf8');
  for (const part of ['[a] PO decision for a (material: p)', '[b] first\nsecond (material: p)', '[c] - one\n- two (material: p)']) {
    assert.ok(calls.includes(part), part);
  }
  const empty = await run(['gate', 'open', 'd', '--material='], at);
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /--material PATH required/);
});

test('usage shows what is required, and a missing required value says why', async () => {
  const at = scratch();
  const usage = (await run(['gate', '--help'], at)).stdout;
  assert.match(usage, /team gate open \(--material PATH\) \[--question TEXT\].* <NAME>\n/);
  assert.match(usage, /team gate resolve \(--answer TEXT\) <NAME\|gate-id>\n/);
  assert.equal((await run(['gate', 'resolve', 'g'], at)).stderr, "team: gate resolve: --answer TEXT required (the PO's answer)\n");
  assert.equal((await run(['gate', 'resolve', '--answer', 'y'], at)).stderr, 'team: gate resolve: NAME or gate id required\n');
  assert.ok(!existsSync(at.vars.MARKER));
});
