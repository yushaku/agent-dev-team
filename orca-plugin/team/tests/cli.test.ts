import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { legacy } from '../commands/legacy.ts';
import { scratch, team } from './fixture.ts';

const MATERIAL = '--material';
const NAME_RULE = 'NAME must match [A-Za-z0-9][A-Za-z0-9._-]*';
const run = (args: string[], at = scratch(), bin = team) => spawnSync(bin, args, { cwd: at.repo, env: at.vars, encoding: 'utf8' });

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

void test('every ported command declares a summary, flag help, refusals and an example', () => {
  const unported = new Set(legacy.map((c) => c.name));
  const ported = listedIn(run(['--help']).stdout).filter((name) => !unported.has(name));
  assert.ok(ported.includes('gate'));
  assert.deepEqual(unbriefed(run(['--help']).stdout), []);
  for (const name of ported) {
    const help = run([name, '--help']).stdout;
    assert.deepEqual(unbriefed(help), [], name);
    for (const command of [name, ...listedIn(help).map((action) => `${name} ${action}`)]) {
      const { status, stdout } = run([...command.split(' '), '--help']);
      assert.equal(status, 0, command);
      assert.deepEqual(helpProblems(command, stdout), [], command);
    }
  }
});

void test('a command rendered without brief, summary, flag brief or refusals is reported', () => {
  const render = (...args: string[]) => run([join(import.meta.dirname, 'help-child.ts'), ...args], scratch(), process.execPath).stdout;
  assert.deepEqual(unbriefed(render('--help')), ['bad']);
  assert.deepEqual(helpProblems('bad', render('bad', '--help')), ['bad: no summary', 'bad: no refusals', 'bad: no brief: [--a]']);
  assert.ok(helpProblems('other', render('bad', '--help')).includes('other: no example'));
});

void test('team --help lists ported and legacy commands, one line each', () => {
  const { status, stdout } = run(['--help']);
  assert.equal(status, 0);
  const listed = listedIn(stdout);
  const all =
    'init spec task dispatch start review fix rereview precheck accept gate status board read close retry pr-preflight verify solo submit agents whoami';
  assert.deepEqual(listed.toSorted(), all.split(' ').toSorted());
  assert.match(stdout, /\$TEAM_FEATURE, else the feature whose workspace/);
});

void test('team gate --help shows flags, refusals and an example', () => {
  const { status, stdout } = run(['gate', '--help']);
  assert.equal(status, 0);
  for (const part of ['--material PATH', '--answer TEXT', 'Refused:', 'Example:', 'team gate open gate1']) {
    assert.ok(stdout.includes(part), part);
  }
});

void test('a legacy command --help prints its own block, spec with the spec flags', () => {
  const { status, stdout } = run(['spec', '--help']);
  assert.equal(status, 0);
  assert.match(stdout, /spec \[feature\] <role>[\s\S]*--catalog ALIAS/);
  assert.doesNotMatch(stdout, /rereview/);
});

void test('an unported command runs the legacy script with the same argv and exit code', () => {
  const { status, stderr } = run(['agents', 'bogus value']);
  assert.equal(status, 1);
  assert.equal(stderr, 'team: agents: unknown bogus value\n');
});

void test('an unknown command is refused with the command list and never reaches legacy', () => {
  const { status, stderr } = run(['bogus']);
  assert.equal(status, 2);
  assert.match(stderr, /^team: unknown command bogus\n[\s\S]*\n {2}gate /);
  assert.doesNotMatch(stderr, /Spec flags:/);
});

void test('the shim works through a symlink on PATH', () => {
  const at = scratch();
  const link = join(at.repo, 'team-link');
  symlinkSync(team, link);
  assert.equal(run(['--help'], at, link).status, 0);
});

void test('an unknown flag or a flag given twice is refused by every gate action', () => {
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
  for (const [args, message] of cases) {
    const { status, stderr } = run(['gate', ...args], at);
    assert.equal(status, 1, args.join(' '));
    assert.equal(stderr, `team: ${message}\n`);
  }
  assert.equal(readFileSync(join(at.feature, 'run.json'), 'utf8'), state);
  assert.ok(!existsSync(at.vars.MARKER));
});

void test('a flag value that looks like a flag or spans lines is taken as the value', () => {
  const at = scratch();
  for (const [name, question] of [
    ['a', '--help'],
    ['b', '-h'],
    ['c', '- one\n- two'],
  ] as const) {
    const r = run(['gate', 'open', name, MATERIAL, '--x=y', '--question', question], at);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /\(material --x=y\)/);
  }
});

void test('a feature before the action is taken, also for --help', () => {
  assert.match(run(['gate', 'x', 'open', '--help']).stdout, /team gate open/);
  assert.match(run(['gate', 'no-such-feature', 'open', '--help']).stdout, /team gate open/);
});

void test('the shim without installed dependencies says how to install them', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'team-ts-bare-')));
  mkdirSync(join(root, 'bin'));
  copyFileSync(team, join(root, 'bin/team'));
  const { status, stderr } = run(['--help'], scratch(), join(root, 'bin/team'));
  assert.equal(status, 1);
  assert.equal(stderr, `team: dependencies missing; run: pnpm --dir ${root}/orca-plugin install\n`);
});

void test('a NAME that does not match the rule, or a one-letter unknown flag, touches neither Orca nor run.json', () => {
  const at = scratch();
  run(['gate', 'open', 'kept', MATERIAL, 'a'], at);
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
  for (const args of cases) {
    const { status, stderr } = run(['gate', ...args], at);
    assert.equal(status, 1, args.join(' '));
    assert.ok(stderr.includes(NAME_RULE), stderr);
  }
  assert.equal(readFileSync(join(at.feature, 'run.json'), 'utf8'), state);
  assert.equal(readFileSync(at.vars.MARKER, 'utf8'), calls);
});

void test('an empty or multi-line value attached with = is read as the value', () => {
  const at = scratch();
  assert.equal(run(['gate', 'open', 'a', '--material=p', '--question='], at).status, 0);
  assert.equal(run(['gate', 'open', 'b', '--material=p', '--question=first\nsecond'], at).status, 0);
  assert.equal(run(['gate', 'open', 'c', MATERIAL, 'p', '--question=- one\n- two'], at).status, 0);
  const calls = readFileSync(at.vars.MARKER, 'utf8');
  for (const part of ['[a] PO decision for a (material: p)', '[b] first\nsecond (material: p)', '[c] - one\n- two (material: p)']) {
    assert.ok(calls.includes(part), part);
  }
  const empty = run(['gate', 'open', 'd', '--material='], at);
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /--material PATH required/);
});

void test('usage shows what is required, and a missing required value says why', () => {
  const at = scratch();
  const usage = run(['gate', '--help'], at).stdout;
  assert.match(usage, /team gate open \(--material PATH\) \[--question TEXT\].* <NAME>\n/);
  assert.match(usage, /team gate resolve \(--answer TEXT\) <NAME\|gate-id>\n/);
  assert.equal(run(['gate', 'resolve', 'g'], at).stderr, "team: gate resolve: --answer TEXT required (the PO's answer)\n");
  assert.equal(run(['gate', 'resolve', '--answer', 'y'], at).stderr, 'team: gate resolve: NAME or gate id required\n');
  assert.ok(!existsSync(at.vars.MARKER));
});
