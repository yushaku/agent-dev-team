import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { scratchRun, taskRecord } from './fixture.ts';

type At = ReturnType<typeof scratchRun>;
type Task = { kind: string; refs: string[]; target: string | null; output: string; title: string; dispatches: { id: string; terminal: string }[] };

const tasks = (at: At) => Object.values(at.state().tasks as Record<string, Task>);
const SELECTION = '--selection';
const SUPPORT = 'support-engineer';
const work = ['--goal', 'g', '--scope', 's', SELECTION, 'x'];
const spec = (at: At, role: string, alias: string, ...more: string[]) => at.ok(['spec', role, '--catalog', alias, ...work, ...more]);
const SPEC = 'spec';
const BUILDER = 'builder';
const REVIEWER = 'reviewer';
const START = 'start';
const DISPATCH = 'dispatch';
const NOT_ABOVE = /Reviewer tier work is not above the Builder/;
const TERMINAL = '--terminal';
const PRIOR = '01-reviewer.md';
const WORKER_START = 'orchestration worker-start';
const edit = (file: string, change: (text: string) => string) => {
  writeFileSync(file, change(readFileSync(file, 'utf8')));
};

void test('a value given to a flag that takes none is refused with exit 1 and no side effect; --help still helps', () => {
  const at = scratchRun();
  for (const args of [
    [SPEC, BUILDER, '--help='],
    [SPEC, '--help=yes'],
    [START, BUILDER, '-h=1'],
    ['init', 'y', '--objective', 'o', '--here=true'],
    ['gate', 'open', 'g', '--material', 'm', '--help='],
    ['agents', '--json=1'],
    ['board', 'completed', '--helpAll='],
    ['status', 'x', '--json', '--help='],
    ['close', 'x', '--merge', '--help=x'],
    ['--help='],
    ['--help', '--help='],
    ['help', '--help='],
    ['help', 'gate', '--help=1'],
    ['review', '--help', '--help='],
    ['status', 'x', '--verbose', '--help='],
    ['bogus', '--help='],
  ]) {
    at.refused(args, /^team: \S+: \S+ takes no value\n$/);
  }
  for (const args of [
    [SPEC, '--help'],
    ['init', '-h'],
  ]) {
    assert.match(at.ok(args), /^USAGE/);
  }
  assert.match(at.ok([SPEC, BUILDER, '--catalog', 'w', '--goal', '--help=x', '--scope', 's', SELECTION, 'x']), /01-builder\.md$/);
});

void test('the value of a legacy option is never read as --help=', () => {
  const at = scratchRun();
  for (const args of [
    ['submit', 'none.md', '--summary', '--help= is now refused', '--check'],
    ['retry', 'x', 'nothing', '--reason', '--help=x'],
    ['accept', 'x', '--unreviewed', '-h=1'],
  ]) {
    assert.doesNotMatch(at.call(args).stderr, /takes no value/, args.join(' '));
  }
  at.refused(['submit', 'none.md', '--check', '--help='], /--help takes no value/);
});

void test('spec refuses bad roles, kinds, rounds, names, tickets and targets, writing nothing', () => {
  const at = scratchRun();
  const cases: [string[], RegExp][] = [
    [['qc'], /unknown feature or role 'qc'/],
    [[BUILDER, '--kind', 'nope'], /bad --kind nope/],
    [[BUILDER, '--kind', 'fix'], /--round N \(positive\) required for fix/],
    [[BUILDER, '--round', '0'], /--round N \(positive\) required/],
    [[BUILDER, '--cause', 'luck'], /bad --cause luck/],
    [[BUILDER, '--name', '../up'], /bad --name/],
    [[BUILDER, '--ticket', 't.md', '--goal', 'g'], /--ticket replaces --goal/],
    [[BUILDER, '--ticket', 'missing.md'], /ticket missing\.md not found/],
    [[BUILDER, '--target', 'nope'], /target nope is not a commit/],
    [[BUILDER, '--bogus', 'x'], /spec: unknown --bogus/],
    [[BUILDER, '--goal', 'a', '--goal', 'b'], /--goal given twice/],
    [[BUILDER, '--reuse', BUILDER], /no dispatched builder Task/],
    [[], /<role> required/],
  ];
  for (const [args, message] of cases) {
    at.refused([SPEC, ...args], message);
  }
});

void test('spec refuses an unknown, disabled or ambiguous catalog alias by name', () => {
  const at = scratchRun();
  const cases: [string[], RegExp][] = [
    [['nope'], /alias nope not in models\.catalog .*\(aliases: both, noagent, none, off, t, w, w2\)/],
    [['constructor'], /alias constructor not in models\.catalog/],
    [['off'], /models\.catalog\.off is disabled/],
    [['noagent'], /models\.catalog\.noagent has no agent/],
    [['none'], /none is in no models\.tiers entry/],
    [['both'], /both is in tiers fast,work; pass --tier/],
    [['w', '--tier', 'fast'], /w is not in tier fast/],
  ];
  for (const [args, message] of cases) {
    at.refused([SPEC, BUILDER, '--catalog', ...args], message);
  }
});

void test('a missing run.json, a malformed record or config is refused before Orca is called', () => {
  const at = scratchRun();
  const file = join(at.feature, 'run.json');
  const good = readFileSync(file, 'utf8');
  for (const [broken, message] of [
    [{ tasks: [] }, /tasks is not an object/],
    [{ tasks: { a: { spec: 's' } } }, /tasks\.a is not a Task record/],
    [{ tasks: { a: { spec: 's', role: BUILDER, dispatches: [{}] } } }, /tasks\.a is not a Task record/],
    [{ run: 5 }, /no run; fix/],
    [{ tasks: { a: { spec: 's', role: BUILDER, dispatches: [], kind: 'build' } } }, /tasks\.a has malformed Task facts/],
  ] as const) {
    writeFileSync(file, JSON.stringify({ ...(JSON.parse(good) as object), ...broken }));
    at.refused([DISPATCH, 'a'], message);
  }
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(good) as object), specs: [] }));
  at.refused([SPEC, BUILDER], /specs is not an object/);
  writeFileSync(file, good);
  const config = join(at.repo, '.team/config.yaml');
  writeFileSync(config, 'models: |\n  x\n');
  at.refused([SPEC, BUILDER], /cannot read .*config\.yaml/);
  rmSync(config);
  rmSync(file);
  at.refused([SPEC, BUILDER], /run: team init/, { TEAM_FEATURE: 'x' });
});

void test('a Reviewer runs a tier above every Builder, at spec, task and dispatch time', () => {
  const at = scratchRun();
  const early = spec(at, REVIEWER, 'w2', '--name', 'early');
  const built = spec(at, BUILDER, 'w');
  at.ok([START, built]);
  const terminal = tasks(at)[0]?.dispatches[0]?.terminal ?? '';
  const session = new RegExp(`Reviewer terminal ${terminal} is a Builder's session`);
  at.refused([SPEC, REVIEWER, '--catalog', 'w2', ...work], NOT_ABOVE);
  at.refused(['task', early], NOT_ABOVE);
  at.refused([START, REVIEWER, '--reuse', BUILDER, ...work], session);
  at.refused([SPEC, REVIEWER, '--reuse', BUILDER, ...work], NOT_ABOVE);
  at.refused([SPEC, BUILDER, '--reuse', BUILDER, '--tier', 'top', ...work], /--reuse builder runs at tier work, not top/);
  const review = spec(at, REVIEWER, 't');
  at.refused([START, review, TERMINAL, terminal], session);
  const id = at.ok(['task', review]);
  at.refused([DISPATCH, id, TERMINAL, terminal], session);
  at.refused([DISPATCH, id, '--catalog', 'w'], /w is not in tier top/);
});

void test('dispatch checks the Reviewer tier against the Builders of now, also on a reused or kept terminal', () => {
  const at = scratchRun();
  const queued = at.ok(['task', spec(at, REVIEWER, 'w2', '--kind', 'other')]);
  at.ok([START, spec(at, BUILDER, 'w')]);
  at.refused([DISPATCH, queued], NOT_ABOVE);
  at.ok([START, spec(at, SUPPORT, 'both', '--tier', 'fast')]);
  const top = at.ok(['task', spec(at, REVIEWER, 't')]);
  const low = /Reviewer tier fast is not above the Builder/;
  at.refused([DISPATCH, top, '--reuse', SUPPORT], low);
  const terminal = tasks(at).at(-2)?.dispatches[0]?.terminal ?? '';
  at.refused([DISPATCH, top, TERMINAL, terminal], low);
  const unknown = /term_elsewhere: its tier is not in run\.json/;
  at.refused([DISPATCH, top, TERMINAL, 'term_elsewhere'], unknown);
  // A Task attached to a kept terminal says nothing about what runs there.
  const attach = (where: string) => at.ok([DISPATCH, at.ok(['task', spec(at, SUPPORT, 't')]), TERMINAL, where]);
  attach('term_elsewhere');
  at.refused([DISPATCH, top, TERMINAL, 'term_elsewhere'], unknown);
  at.refused([DISPATCH, top, '--reuse', SUPPORT], unknown);
  attach(terminal);
  at.refused([DISPATCH, top, TERMINAL, terminal], low);
  at.refused([START, spec(at, REVIEWER, 't'), TERMINAL, terminal], low);
  at.ok([DISPATCH, top]);
});

void test('a reused Reviewer is refused once a Builder runs on its tier', () => {
  const at = scratchRun();
  at.ok([START, spec(at, BUILDER, 'both', '--tier', 'fast')]);
  at.ok([START, spec(at, REVIEWER, 'w2')]);
  at.ok([START, spec(at, BUILDER, 'w')]);
  at.refused([SPEC, REVIEWER, '--reuse', REVIEWER, ...work], NOT_ABOVE);
});

void test('a write that fails after the worker started names the Dispatch instead of asking for another', () => {
  const at = scratchRun();
  const built = spec(at, BUILDER, 'w');
  mkdirSync(join(at.feature, 'routing.jsonl'));
  const r = at.call([START, built]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Dispatch ctx_\d+ of task_\d+ is running, but writing .*routing\.jsonl failed/);
  assert.doesNotMatch(r.stderr, /with no worker/);
});

void test('hand edits of the Measurement, Refs, Review-Target and Output lines change nothing', () => {
  const at = scratchRun();
  const reports = join(at.feature, 'reports');
  mkdirSync(reports);
  writeFileSync(join(reports, PRIOR), '## Standards\n');
  const open = { id: 'S7', task: 't', axis: 'standards', severity: 'must', location: 'a:1', text: 'x', status: 'open' };
  mkdirSync(join(at.feature, 'findings'));
  writeFileSync(join(at.feature, 'findings/S7.json'), JSON.stringify(open));
  // The review Task the fix answers: the same work.
  const review = { ...taskRecord('reviewer', 'review'), output: join(reports, PRIOR), goal: 'g', scope: 's', dispatches: [{ id: 'c' }] };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...at.state(), tasks: { t: review } }));
  const file = spec(at, BUILDER, 'w', '--kind', 'fix', '--round', '1', '--ref', join(reports, PRIOR), '--target', 'HEAD');
  edit(file, (t) =>
    t
      .replace(/^Measurement: .*$/m, 'Measurement: {"kind":"review","round":9,"cause":null}')
      .replace(/^Refs: .*$/m, 'Refs: none')
      .replace(/^Review-Target: .*$/m, 'Review-Target: deadbeef')
      .replace(/^Output: .*$/m, `Output: FILL: ${join(at.repo, 'elsewhere.md')}`)
      .replace(/^Goal: .*$/m, 'Goal: edited goal')
      .replace(/^Routing: .*$/m, 'Routing: {"tier":"top","catalog":"t","agent":"claude","model":null,"effort":null}'),
  );
  at.ok([START, file]);
  const [, task] = tasks(at);
  assert.equal(task.kind, 'fix');
  assert.equal(task.title, 'builder: fix r1: g');
  assert.deepEqual(task.refs, [join(reports, PRIOR)]);
  assert.match(task.target ?? '', /^[0-9a-f]{40}$/);
  assert.match(readFileSync(join(reports, '01-builder-r1.md'), 'utf8'), /^OPTIONAL: S7 must fix at a:1: team finding answer S7/m);
  assert.ok(!existsSync(join(at.repo, 'elsewhere.md')));
  assert.match(readFileSync(at.vars.MARKER, 'utf8'), /--agent codex --model m --effort low/);
  const sent = readFileSync(`${at.vars.MARKER}.spec`, 'utf8');
  assert.match(sent, /^Measurement: \{"kind":"fix","round":1,"cause":null\}$/m);
  assert.match(sent, new RegExp(`^Review-Target: ${task.target ?? ''}$`, 'm'));
  assert.match(sent, new RegExp(`^Refs: ${join(reports, PRIOR)}$`, 'm'));
  assert.match(sent, /^Output: .*reports\/01-builder-r1\.md /m);
  assert.match(sent, /^Routing: \{"tier":"work"/m);
  assert.doesNotMatch(sent, /deadbeef|elsewhere|edited goal/);
});

void test('spec and start refuse missing judgment fields by flag name; no team-written spec has a FILL line', () => {
  const at = scratchRun();
  writeFileSync(join(at.repo, 't.md'), '# t\n');
  const routed = ['--catalog', 'w'];
  const cases: [string[], RegExp][] = [
    [[], /missing --catalog \(or --reuse\), --selection, --goal, --scope/],
    [routed, /missing --selection, --goal, --scope\n/],
    [[...routed, SELECTION, 'x', '--goal', 'g'], /missing --scope\n/],
    [[...routed, SELECTION, ' ', '--goal', '', '--scope', 's'], /missing --selection, --goal\n/],
    [[...routed, '--ticket', 't.md'], /missing --selection\n/],
  ];
  for (const command of [SPEC, START]) {
    for (const [args, message] of cases) {
      at.refused([command, BUILDER, ...args], message);
    }
  }
  assert.doesNotMatch(readFileSync(at.ok([SPEC, BUILDER, ...routed, '--ticket', 't.md', SELECTION, 'x']), 'utf8'), /FILL:/);
});

void test('task sends the text generated from the flags, whatever the file says, even when a value looks like a field', () => {
  const at = scratchRun();
  const scope = 'src/\nGoal: savings target';
  const file = at.ok([SPEC, BUILDER, '--catalog', 'w', SELECTION, 'x', '--goal', 'Implement cancellation', '--scope', scope]);
  const written = readFileSync(file, 'utf8');
  writeFileSync(file, 'Goal: other\n');
  at.ok(['task', file]);
  assert.equal(readFileSync(`${at.vars.MARKER}.spec`, 'utf8'), written);
  assert.equal(tasks(at)[0]?.title, 'builder: Implement cancellation');
});

void test('task refuses a spec it did not write and a refused task-create', () => {
  const at = scratchRun();
  const task = 'task';
  const hand = join(at.repo, 'hand.md');
  writeFileSync(hand, 'Role: builder\n');
  at.refused([task, 'missing.md'], /spec missing\.md not found/);
  at.refused([task, hand], /not written by team spec/);
  at.refused([task], /<spec> required/);
  const good = spec(at, BUILDER, 'w');
  const r = at.call([task, good], { FAKE_FAIL: 'orchestration task-create' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /orca orchestration task-create failed/);
  assert.deepEqual(tasks(at), []);
});

void test('dispatch refuses bad flags, unknown Tasks and a refused worker-start', () => {
  const at = scratchRun();
  const built = spec(at, BUILDER, 'w');
  const cases: [string[], RegExp][] = [
    [[built], /no Task for .*; run team task first/],
    [['constructor'], /constructor not in run\.json/],
    [['a', TERMINAL, 't', '--reuse', BUILDER], /--terminal and --reuse are exclusive/],
    [['a', '--catalog', 'w', TERMINAL, 't'], /--catalog starts a new worker/],
    [[], /<task-id\|spec> required/],
  ];
  for (const [args, message] of cases) {
    at.refused([DISPATCH, ...args], message);
  }
  const id = at.ok(['task', built]);
  at.refused([DISPATCH, id, '--reuse', BUILDER], /no builder worker terminal/);
  for (const env of [{ FAKE_FAIL: WORKER_START }, { FAKE_EMPTY: WORKER_START }] as Record<string, string>[]) {
    assert.equal(at.call([DISPATCH, id], env).status, 1);
  }
  assert.deepEqual(tasks(at)[0]?.dispatches, []);
  assert.ok(!existsSync(join(at.feature, 'routing.jsonl')));
  edit(join(at.feature, 'run.json'), (t) => t.replace(/"tasks": \{/, '"tasks": {"solo": {"spec": "s", "role": "qc", "dispatches": []},'));
  at.refused([DISPATCH, 'solo'], /solo has no Routing in run\.json/);
});

void test('start refuses spec flags on a spec file and removes the spec of a refused Task', () => {
  const at = scratchRun();
  const built = spec(at, BUILDER, 'w');
  at.refused([START, built, '--catalog', 'w'], /spec flags \(--catalog\) need a role/);
  at.refused([START], /<spec\|role> required/);
  const before = readFileSync(join(at.feature, 'run.json'), 'utf8');
  const r = at.call([START, BUILDER, '--catalog', 'w', ...work], { FAKE_FAIL: 'orchestration task-create' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /team: removed .*02-builder\.md\n/);
  assert.ok(!existsSync(join(at.feature, 'specs/02-builder.md')));
  assert.equal(readFileSync(join(at.feature, 'run.json'), 'utf8'), before);
  const failed = at.call([START, BUILDER, '--catalog', 'w', ...work], { FAKE_FAIL: WORKER_START });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /is ready with no worker\. .*team dispatch x task_/);
});

void test('board refuses no status and passes on what Orca refuses', () => {
  const at = scratchRun();
  at.refused(['board'], /<status> required/);
  at.refused(['board', ''], /<status> required/);
  const r = at.call(['board', 'nope'], { FAKE_FAIL: 'worktree set' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /orca worktree set failed/);
});

void test('init refuses a missing name or objective, no repo, and receipts without ids', () => {
  const at = scratchRun();
  const init = 'init';
  const objective = '--objective';
  at.refused([init, objective, 'o'], /feature name required/);
  at.refused([init, '', objective, 'o'], /feature name required/);
  at.refused([init, '-y', objective, 'o'], /unknown -y/);
  at.refused([init, 'y'], /--objective required/);
  at.refused([init, 'y', '--objective='], /--objective required/);
  at.refused([init, 'y', objective, 'o', '--no-here'], /unknown --no-here/);
  const outside = at.call([init, 'y', objective, 'o'], {}, '/');
  assert.equal(outside.status, 1);
  assert.match(outside.stderr, /not inside a git repo/);
  for (const [args, empty, message] of [
    [[], 'worktree create', /worktree receipt has no path/],
    [['--here'], 'orchestration run-create', /run-create receipt has no runId/],
  ] as const) {
    const r = at.call([init, 'y', objective, 'o', ...args], { FAKE_EMPTY: empty });
    assert.equal(r.status, 1);
    assert.match(r.stderr, message);
    assert.ok(!existsSync(join(at.repo, '.team/y/run.json')));
  }
  const made = at.call([init, 'z', objective, 'o', '--here']);
  assert.equal(made.status, 0, made.stderr);
  assert.match(made.stderr, /\{"team":"init","run":"run_1"\}/);
});

void test('agents refuses both outputs, --check without a repo or config, config errors and a failing Orca', () => {
  const at = scratchRun();
  const agents = 'agents';
  const check = '--check';
  at.refused([agents, '--json', check], /exclusive/);
  at.refused([agents, 'bogus'], /agents: unknown bogus/);
  const outside = at.call([agents, check], {}, '/');
  assert.match(outside.stderr, /run inside the repo/);
  const errors = at.call([agents, check]);
  assert.equal(errors.status, 1);
  assert.match(errors.stdout, /error: catalog\.w: agent codex is not installed.*\n[\s\S]*models: \d+ error\(s\)/);
  const down = at.call([agents], { FAKE_FAIL: 'agent installed' });
  assert.equal(down.status, 1);
  assert.match(down.stderr, /orca agent installed failed/);
  assert.equal(at.call([agents], { FAKE_EMPTY: 'agent installed' }).status, 1);
  rmSync(join(at.repo, '.team/config.yaml'));
  const none = at.call([agents, check]);
  assert.match(none.stderr, /no .*config\.yaml/);
  mkdirSync(join(at.repo, 'sub'));
  assert.match(at.ok([agents]), /^ghost: no CLI on PATH/);
});

void test('a flag value starting with FILL: is refused by spec and start, naming the flag', () => {
  const at = scratchRun();
  const base = [BUILDER, '--catalog', 'w'];
  for (const command of [SPEC, START]) {
    at.refused([command, ...base, '--goal', 'FILL: goal', '--scope', 's', SELECTION, 'x'], new RegExp(`${command}: --goal starts with FILL:`));
    at.refused([command, ...base, ...work, '--ref', 'ok', '--ref', 'FILL: ref'], /--ref starts with FILL:/);
  }
  at.refused([START, ...base, ...work, '--title', 'FILL: title'], /start: --title starts with FILL:/);
});

void test('spec --help and start --help list the FILL: refusal', () => {
  const at = scratchRun();
  for (const command of [SPEC, START]) {
    assert.match(at.ok([command, '--help']), /\n {2}- a flag value that starts with FILL:/);
  }
});

void test('the default title is the first nonblank Goal line and the worker gets the full Goal', () => {
  const at = scratchRun();
  const goal = '\n  \nShip export\nwith a header row';
  at.ok([START, BUILDER, '--catalog', 'w', '--goal', goal, '--scope', 's', SELECTION, 'x']);
  assert.equal(tasks(at)[0]?.title, 'builder: Ship export');
  assert.ok(readFileSync(`${at.vars.MARKER}.spec`, 'utf8').includes(goal));
});
