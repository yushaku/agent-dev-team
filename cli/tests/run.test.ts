// The session is bound to run.json's Run before a command acts on it in Orca.
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILD_ARGS, each, exec, flow, REVIEW, scratch, scratchRun, team, test } from './fixture.ts';

const SPEC = 'spec.md';
const MATERIAL = '--material';
const OTHER = { FAKE_CURRENT: 'run_other' };
const REFUSED = { ...OTHER, FAKE_FAIL: 'orchestration run-use' };
const calls = (at: { vars: { MARKER: string } }) => readFileSync(at.vars.MARKER, 'utf8');
const BOUND = /team: bound this session to Run run_1 \(was run_other\)/g;

const commands = [
  ['task', 'none.md'],
  ['dispatch', 'task_1'],
  BUILD_ARGS,
  REVIEW,
  ['fix'],
  ['rereview'],
  ['retry', 'builder', '--reason', 'r'],
  ['gate', 'open', 'gate1', MATERIAL, SPEC],
  ['gate', 'resolve', 'gate3', '--answer', 'yes'],
  ['accept'],
  ['close'],
  ['solo', 'x', '--role', 'qc', '--goal', 'g'],
  ['status'],
  ['init', 'x', '--objective', 'o'],
];

test('every command that acts on the Run refuses, before any change, when Orca will not bind it', async () => {
  const at = flow();
  appendFileSync(join(at.repo, '.git/info/exclude'), 'claude\n');
  const state = () => readFileSync(join(at.feature, 'run.json'), 'utf8');
  const gate = { name: 'gate3', id: 'gate_3', task: 'task_1', material: SPEC, status: 'open' };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...at.state(), gates: [gate] }));
  const before = state();
  await each(commands, async (args) => {
    const r = await at.call(args, REFUSED);
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /run-use refused: this session's Run is run_other, run\.json's Run is run_1; nothing changed/, args.join(' '));
    assert.equal(state(), before, args.join(' '));
  });
  // Nothing but the check and the refused bind reached Orca.
  assert.deepEqual(
    [
      ...new Set(
        calls(at)
          .trim()
          .split('\n')
          .map((line) => line.split(' ')[1]),
      ),
    ],
    ['run-current', 'run-use'],
  );
});

test("a worker's command never binds the session: it runs where Orca refuses run-use", async () => {
  const at = flow();
  await at.built();
  const commandsOfWorker = [['precheck'], ['verify'], ['submit', 'none.md'], ['finding', 'list'], ['read', 'builder'], ['whoami']];
  await each(commandsOfWorker, async (args) => {
    const from = calls(at).length;
    const r = await at.call(args, REFUSED);
    assert.doesNotMatch(r.stderr, /run-use/, args.join(' '));
    assert.doesNotMatch(calls(at).slice(from), /run-use/, args.join(' '));
  });
  assert.equal((await at.call(['precheck'], REFUSED)).status, 0);
});

test('a command binds the Run, says so once, then acts', async () => {
  const at = scratchRun();
  const r = await at.call(['status'], OTHER);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.match(BOUND)?.length, 1);
  assert.match(calls(at), /run-use --id run_1[\s\S]*task-list/);
});

test('a session already on the Run is not bound again', async () => {
  const at = scratchRun();
  const r = await at.call(['status'], { FAKE_CURRENT: 'run_1' });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /bound this session/);
  assert.doesNotMatch(calls(at), /run-use/);
});

test('init reusing run.json binds its Run', async () => {
  const at = scratchRun();
  const r = await at.call(['init', 'x', '--objective', 'o'], OTHER);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.match(BOUND)?.length, 1);
  assert.match(calls(at), /run-use --id run_1/);
  assert.doesNotMatch(calls(at), /run-create/);
});

test('a refused solo leaves the Git exclude file as it was', async () => {
  const at = scratchRun();
  const exclude = () => readFileSync(join(at.repo, '.git/info/exclude'), 'utf8');
  const before = exclude();
  const r = await at.call(['solo', 'x', '--role', 'qc', '--goal', 'g'], REFUSED);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /run-use refused/);
  assert.equal(exclude(), before);
});

test('solo on an existing feature checks the Run binding once', async () => {
  await each(['run_1', 'run_other'], async (current) => {
    const at = scratchRun();
    const r = await at.call(['solo', 'x', '--role', 'qc', '--goal', 'g'], { FAKE_CURRENT: current });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(calls(at).match(/run-current/g)?.length, 1);
    assert.equal(calls(at).match(/run-use/g)?.length ?? 0, current === 'run_1' ? 0 : 1);
  });
});

test('a gate refused on run.json alone does not rebind the session', async () => {
  const at = scratchRun();
  const cases: [string[], RegExp][] = [
    [['gate', 'open', 'gate1', '--task', 'task_absent', MATERIAL, SPEC], /task_absent not in run\.json/],
    [['gate', 'resolve', 'gate9', '--answer', 'y'], /no open gate gate9/],
  ];
  await each(cases, ([args, message]) => at.refused(args, message, OTHER));
});

test('a run.json without a Run id is refused before Orca', async () => {
  const at = scratch();
  const file = join(at.feature, 'run.json');
  await each([undefined, 7, ''], async (run) => {
    const before = JSON.stringify({ run, workspace: { path: at.repo }, tasks: { task_1: {} } });
    writeFileSync(file, before);
    const r = await exec(team, ['gate', 'open', 'gate1', MATERIAL, SPEC], { cwd: at.repo, env: at.vars });
    assert.equal(r.status, 1, String(run));
    assert.match(r.stderr, /run\.json: no run/);
    assert.equal(readFileSync(file, 'utf8'), before);
  });
  assert.ok(!existsSync(at.vars.MARKER));
});
