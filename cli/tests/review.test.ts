// precheck's rules, what a review is bound to, and what a round hands to its worker.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { flow, REVIEW, test } from './fixture.ts';

type At = ReturnType<typeof flow>;
const CHANGES = 'changes requested';
const PRECHECK = 'precheck';
const BASE = '--base';
const SELECTION = '--selection';
const SPEC_REVIEWER = ['spec', 'reviewer', '--catalog', 't', '--goal', 'g', '--scope', 's', SELECTION, 'x'];
const SKILLS = /^Skills: (.*)$/m;

const read = (path: string) => readFileSync(path, 'utf8');
const put = (at: At, files: Record<string, string>) => {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(at.repo, name)), { recursive: true });
    writeFileSync(join(at.repo, name), content);
  }
};
const save = (at: At, message: string) => {
  at.git('add', '-A');
  at.git('commit', '-qm', message);
  return at.git('rev-parse', 'HEAD');
};
/** A fake gitleaks first on PATH: a leak when secret.txt exists; each run is counted. */
function gitleaks(at: At) {
  const bin = join(dirname(at.repo), 'bin');
  const counted = join(bin, 'runs');
  mkdirSync(bin);
  const script = [
    '#!/bin/sh',
    `echo x >>${counted}`,
    '[ -f secret.txt ] || exit 0',
    String.raw`printf 'Finding: REDACTED\nFile:        secret.txt\nLine:        1\n'; exit 9`,
  ];
  writeFileSync(join(bin, 'gitleaks'), script.join('\n'));
  chmodSync(join(bin, 'gitleaks'), 0o755);
  const vars: Record<string, string | undefined> = at.vars;
  vars.PATH = `${bin}:${vars.PATH ?? ''}`;
  return () => read(counted).split('\n').filter(Boolean).length;
}
const logOf = (spec: string) => /(\S+\/precheck-[^; ]*\.log)/.exec(read(spec))?.[1] ?? '';

test('precheck passes a clean range and names an empty or bad one', async () => {
  const at = flow();
  at.commit('one');
  assert.match(await at.ok([PRECHECK, BASE, 'main']), /^precheck: 0 must, 0 look/m);
  assert.match((await at.call([PRECHECK, BASE, 'HEAD'])).stdout, /^must: no changes in the range/m);
  await at.refused([PRECHECK, BASE, 'nope'], /base nope is not a commit/);
});

test('precheck reports what is Must fix by rule and what needs a look', async () => {
  const at = flow();
  gitleaks(at);
  at.git('switch', '-q', 'main');
  put(at, { 'shared.txt': 'base\n', 'tests/a.test.js': 'assert 1\nassert 2\nassert 3\n', 'tests/old.test.js': 'x\n' });
  save(at, 'base');
  at.git('switch', '-q', '-C', 'feat/x');
  at.git('switch', '-q', 'main');
  put(at, { 'shared.txt': 'main\n' });
  save(at, 'main moves');
  at.git('switch', '-q', 'feat/x');
  rmSync(join(at.repo, 'tests/old.test.js'));
  put(at, {
    'shared.txt': 'mine\n',
    'AGENTS.md': 'rule\n',
    'secret.txt': 'key\n',
    'tests/a.test.js': 'assert 1\nit.only("x")\nassert 9\n',
    'c.txt': 'a\n<<<<<<< HEAD\nb\n',
    'package.json': '{}\n',
    'big.txt': 'x'.repeat(1_100_000),
    'notes.md': 'use it.only( to focus\n',
  });
  save(at, 'wip: all');
  const out = await at.call([PRECHECK, BASE, 'main']);
  assert.equal(out.status, 1);
  for (const line of [
    'must: agent instructions changed: AGENTS.md',
    'must: possible secret: secret.txt:1',
    'must: conflict marker: c.txt:2',
    'look: deleted test file: tests/old.test.js',
    'look: fewer assertions: tests/a.test.js (-2 +1)',
    'look: skip or lint-off marker: tests/a.test.js:2:',
    'look: check config changed: package.json',
    'look: large file: big.txt',
    'look: conflicts with main: shared.txt',
  ]) {
    assert.ok(out.stdout.includes(line), line);
  }
  assert.match(out.stdout, /^look: commit to squash: \w+ wip: all$/m);
  assert.doesNotMatch(out.stdout, /notes\.md/);
});

test("review takes the Builder's precheck of the same range, with the ticket's criteria", async () => {
  const at = flow();
  const runs = gitleaks(at);
  const ticket = join(at.feature, '01-t.md');
  writeFileSync(ticket, '# 01\n\n- [ ] [Builder] behaviour one\n');
  at.commit('one');
  await at.ok(['start', 'builder', '--catalog', 'w', '--ticket', ticket, SELECTION, 'x']);
  at.submitted('implemented');
  await at.ok([PRECHECK]);
  await at.ok(REVIEW);
  assert.equal(runs(), 1);
  const evidence = logOf(at.last().spec);
  assert.match(read(evidence), /^range: main\.\.\.[\s\S]*^criterion: \[Builder\] behaviour one$/m);
  assert.match(SKILLS.exec(at.specText())?.[1] ?? '', /code-review/);
  await at.call([PRECHECK, BASE, 'HEAD']);
  assert.match(read(evidence), /^range: main\.\.\./);
});

test('a re-review is bound to the commit it was dispatched at, whatever HEAD is by then', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(CHANGES);
  await at.finding(review);
  const reviewedAt = at.git('rev-parse', '--short=9', 'HEAD');
  await at.ok(['fix']);
  at.commit('two');
  at.submitted('implemented');
  const target = at.git('rev-parse', 'HEAD');
  at.vars.FAKE_COMMIT_IN = at.repo;
  await at.ok(['rereview']);
  at.vars.FAKE_COMMIT_IN = '';
  assert.notEqual(at.git('rev-parse', 'HEAD'), target);
  const spec = at.specText();
  assert.match(read(logOf(at.last().spec)), new RegExp(`^range: main\\.\\.\\.${target.slice(0, 7)}`, 'm'));
  assert.match(spec, new RegExp(`^Review-Target: ${target}$`, 'm'));
  assert.match(spec, new RegExp(`git diff ${reviewedAt}\\.\\.${target.slice(0, 7)}`));
  assert.equal(SKILLS.exec(spec)?.[1]?.includes('code-review'), false);
  at.commit('late');
  await at.ok(['finding', 'answer', 'P1', '--reject', 'no']);
  await at.ok(['finding', 'verify', 'P1', 'resolved', '--evidence', 'read']);
  await at.ok(['verify']);
  const { output } = at.last();
  writeFileSync(output, read(output).replaceAll(/^FILL:.*$/gm, 'delta'));
  const sent = await at.call(['submit', output, '--from', 'orca_session_id:x']);
  assert.match(sent.stderr, /this review's target/);
  assert.match(read(output), new RegExp(`^Revision: ${target} \\(reviewed`, 'm'));
  await at.refused(['accept'], new RegExp(`changed since the reviewed ${target.slice(0, 9)}: late`));
  const state = at.state() as { tasks: Record<string, object> };
  state.tasks[at.last().id] = { ...state.tasks[at.last().id], target: null };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify(state));
  await at.ok(['submit', output, '--from', 'orca_session_id:x']);
  assert.match(read(output), /^Revision: unknown/m);
});

test('review takes the last dispatched build, and Peers names one Dispatch per role', async () => {
  const at = flow();
  const ticket = (name: string) => {
    const path = join(at.feature, `${name}.md`);
    writeFileSync(path, `# ${name}\n`);
    return path;
  };
  const build = (path: string) => ['start', 'builder', '--catalog', 'w', '--ticket', path, SELECTION, 'x'];
  await at.ok(build(ticket('a')));
  const later = await at.ok(['task', await at.ok(['spec', ...build(ticket('b')).slice(1)])]);
  at.commit('one');
  at.submitted('implemented', at.tasks()[0]?.[0]);
  await at.ok(REVIEW);
  assert.match(at.specText(), /^Ticket: .*a\.md$/m);
  at.submitted(CHANGES);
  await at.ok(['dispatch', 'x', later]);
  at.submitted('implemented', later);
  await at.ok(REVIEW);
  assert.match(at.specText(), /^Ticket: .*b\.md$/m);
  const peers = /^Peers: (.*)$/m.exec(read(await at.ok(SPEC_REVIEWER)))?.[1] ?? '';
  assert.equal(peers.match(/ builder /g)?.length, 1);
  assert.equal(peers.match(/ reviewer /g)?.length, 1);
  assert.match(peers, new RegExp(`${later} builder dispatch:`));
});

test('review asks for a catalog and writes the range, ticket, report and selection', async () => {
  const at = flow();
  const ticket = join(at.feature, '01-t.md');
  writeFileSync(ticket, '# 01\n');
  at.commit('one');
  await at.ok(['start', 'builder', '--catalog', 'w', '--ticket', ticket, SELECTION, 'x']);
  const built = at.submitted('implemented');
  await at.refused(['review'], /catalog required/);
  await at.ok(REVIEW);
  const spec = at.specText();
  assert.match(spec, new RegExp(`Review main\\.\\.\\.${at.git('rev-parse', '--short', 'HEAD')}`));
  assert.match(spec, new RegExp(`^Ticket: ${ticket}$`, 'm'));
  assert.match(spec, /^Refs: \S+reports\/01-builder\.md/m);
  assert.match(spec, /^Selection: Reviewer: t/m);
  assert.equal(at.tasks().find(([id]) => id === built)?.[1].processed?.next, 'review');
});

test('spec pins an explicit --target to a commit', async () => {
  const at = flow();
  const head = at.git('rev-parse', 'HEAD');
  assert.match(read(await at.ok([...SPEC_REVIEWER, '--target', 'HEAD'])), new RegExp(`^Review-Target: ${head}$`, 'm'));
});

test('a fix goes back to the Builder terminal and logs its routing; dispatch --catalog changes the entry within the tier', async () => {
  const at = flow();
  const build = await at.built();
  await at.reviewed(CHANGES);
  await at.ok(['fix']);
  const log = () =>
    read(join(at.feature, 'routing.jsonl'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as Record<string, string>);
  assert.equal(at.last().dispatches[0]?.terminal, at.tasks()[0]?.[1].dispatches[0]?.terminal);
  assert.deepEqual([log().at(-1)?.agent, log().at(-1)?.model, log().at(-1)?.effort], ['codex', 'm', 'low']);
  await at.ok(['dispatch', 'x', build, '--catalog', 'w2']);
  assert.equal(log().at(-1)?.catalog, 'w2');
  await at.refused(['dispatch', 'x', build, '--catalog', 't'], /t is not in tier work/);
});
