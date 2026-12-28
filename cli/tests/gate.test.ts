import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseYaml } from '../config/yaml.ts';
import { updateState } from '../state/store.ts';
import { each, exec, scratch, scratchRun, team, test } from './fixture.ts';

const GATE = 'gate';
const MATERIAL = '--material';
const run = (at: ReturnType<typeof scratch>, ...args: string[]) => exec(team, args, { cwd: at.repo, env: at.vars });
const gates = (state: Record<string, unknown>) => (state.gates ?? []) as { name: string; status: string }[];

/** Waits for the child's marker file; fails with its stderr when it exits first or after 20s. */
async function appears(path: string, child: ChildProcess) {
  let stderr = '';
  child.stderr?.on('data', (chunk) => (stderr += String(chunk)));
  const deadline = Date.now() + 20_000;
  const poll = async (): Promise<void> => {
    if (existsSync(path)) {
      return;
    }
    assert.ok(child.exitCode === null && child.signalCode === null && Date.now() < deadline, `no ${path}: ${stderr}`);
    await delay(20);
    await poll();
  };
  await poll();
}

test('open, list and resolve a gate on the latest Task', async () => {
  const at = scratch();
  const opened = await run(at, GATE, 'open', 'gate1', MATERIAL, 'spec.md');
  assert.equal(opened.stdout, 'gate gate1 opened: gate_1 on task_1 (material spec.md)\n');
  assert.equal((await run(at, GATE, 'x', 'resolve', 'gate1', '--answer', '- yes')).status, 0);
  assert.equal((await run(at, GATE, 'list')).stdout, 'resolved\tgate1\tgate_1\ttask_1\tspec.md\n');
});

test('gate refusals leave run.json unchanged', async () => {
  const at = scratch();
  await run(at, GATE, 'open', 'gate1', MATERIAL, 'a.md');
  const before = at.state();
  const cases: [string[], RegExp][] = [
    [[], /open\|resolve\|list required/],
    [['shut'], /unknown shut \(open\|resolve\|list\)/],
    [['open'], /NAME required/],
    [['open', 'gate2'], /--material PATH required/],
    [['open', 'gate2', MATERIAL], /--material needs a value/],
    [['open', 'gate2', MATERIAL, 'a', '--bogus'], /gate open: unknown --bogus/],
    [['open', 'gate2', MATERIAL, 'a', '--task', 'task_9'], /task_9 not in run\.json/],
    [['open', 'gate1', MATERIAL, 'a'], /already open/],
    [['resolve', 'gate1'], /--answer TEXT required/],
    [['resolve', 'gate9', '--answer', 'y'], /no open gate gate9/],
  ];
  await each(cases, async ([args, message]) => {
    const r = await run(at, GATE, ...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, message);
  });
  assert.deepEqual(at.state(), before);
});

test('a task that is not a record in run.json is refused before Orca', async () => {
  const at = scratch();
  await each(['constructor', '__proto__', 'toString'], async (task) => {
    const r = await run(at, GATE, 'open', 'g', '--task', task, MATERIAL, 'a');
    assert.equal(r.status, 1, task);
    assert.match(r.stderr, /not in run\.json/);
  });
  assert.ok(!existsSync(at.vars.MARKER));
});

test('a Task whose record is not an object is refused before Orca, named or by default', async () => {
  const at = scratch();
  await each([null, 'x', 1, true, []], async (record) => {
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ run: 'run_1', workspace: { path: at.repo }, tasks: { task_1: {}, task_2: record } }));
    await each([['--task', 'task_2'], []], async (selection) => {
      const r = await run(at, GATE, 'open', 'g', ...selection, MATERIAL, 'a');
      assert.equal(r.status, 1, `${JSON.stringify(record)} ${selection.join(' ')}`);
      assert.match(r.stderr, /task_2 not in run\.json/);
    });
  });
  assert.ok(!existsSync(at.vars.MARKER));
});

test('a quoted scalar with escaped quotes and a colon stays a scalar', async () => {
  const at = scratch();
  const yaml = 'verify:\n  - "echo \\"status: &ready\\""\n  - "a \\"b: |\\" # c"\nk: ["x \\", y: &z"]\n';
  writeFileSync(join(at.repo, '.team/config.yaml'), yaml);
  const r = await run(at, GATE, 'list');
  assert.equal(r.stderr, '');
  assert.equal(r.status, 0);
  assert.deepEqual(parseYaml(yaml), { verify: ['echo \\"status: &ready\\"', 'a \\"b: |\\" # c'], k: ['x \\", y: &z'] });
});

test('malformed gate records are refused before Orca and the file is kept', async () => {
  const at = scratch();
  const file = join(at.feature, 'run.json');
  await each([{ oldGate: { status: 'open' } }, 'x', null, [{ status: 'open' }], [null]], async (bad) => {
    const before = JSON.stringify({ run: 'run_1', workspace: { path: at.repo }, tasks: { task_1: {} }, gates: bad });
    writeFileSync(file, before);
    await each([['open', 'sample', MATERIAL, 'spec.md'], ['resolve', 'sample', '--answer', 'y'], ['list']], async (args) => {
      const r = await run(at, GATE, ...args);
      assert.equal(r.status, 1, `${JSON.stringify(bad)} ${args.join(' ')}`);
      assert.match(r.stderr, /run\.json: gates/);
    });
    assert.equal(readFileSync(file, 'utf8'), before);
  });
  assert.ok(!existsSync(at.vars.MARKER));
});

test('list refuses any further argument', async () => {
  const at = scratch();
  await each(['--bogus', 'more', '--constructor=x', '--toString', '--__proto__=x'], async (extra) => {
    const r = await run(at, GATE, 'list', extra);
    assert.equal(r.status, 1, extra);
    assert.match(r.stderr, new RegExp(`gate list: unknown ${extra}`));
  });
});

test('a config outside the YAML subset is refused with its line', async () => {
  const at = scratch();
  await each(
    [
      ['a: 1\nb: &x 2\n', 2],
      ['a: |\n  text\n', 1],
      ['l:\n  - &x k: v\n', 2],
      ['items:\n  - "name": &x value\n', 2],
      ['items:\n  - "name": |\n', 2],
    ] as const,
    async ([yaml, line]) => {
      writeFileSync(join(at.repo, '.team/config.yaml'), yaml);
      const r = await run(at, GATE, 'list');
      assert.equal(r.status, 1, yaml);
      assert.match(r.stderr, new RegExp(`cannot read .*config\\.yaml: line ${String(line)}: unsupported YAML`));
    },
  );
});

test('a gate open and a second writer at the same time both survive', async () => {
  const at = scratch();
  const child = spawn(team, [GATE, 'open', 'gate1', MATERIAL, 'a'], { cwd: at.repo, env: { ...at.vars, FAKE_SLEEP: '1' } });
  const exit = once(child, 'exit');
  await appears(at.vars.MARKER, child);
  updateState(at.feature, (state) => ({ ...state, second: true }));
  assert.deepEqual(await exit, [0, null]);
  assert.equal(at.state().second, true);
  assert.equal(gates(at.state()).length, 1);
});

test('a killed lock holder does not block the next writer', async () => {
  const at = scratch();
  const held = join(at.repo, 'held');
  mkdirSync(held);
  const child = spawn(process.execPath, [join(import.meta.dirname, 'lock-child.ts'), at.feature, join(held, 'yes')]);
  const exit = once(child, 'exit');
  await appears(join(held, 'yes'), child);
  child.kill('SIGKILL');
  await exit;
  const started = Date.now();
  updateState(at.feature, (state) => ({ ...state, after: true }));
  assert.ok(Date.now() - started < 5000);
  assert.equal(at.state().after, true);
});

test('gate1 opens before any Task, on a planning Task that is no worker Task', async () => {
  const at = scratchRun();
  assert.match(await at.ok([GATE, 'open', 'gate1', MATERIAL, 'spec.md']), /^gate gate1 opened: gate_1 on task_1 /);
  await at.refused([GATE, 'open', 'gate1', MATERIAL, 'b.md'], /already open/);
  await at.refused(['accept'], /no dispatched review Task/);
  assert.deepEqual([at.state().tasks, at.state().planning], [{}, ['task_1']]);
  const listed = await at.call(['status'], { FAKE_TASKS: '[{"id":"task_1","status":"blocked","task_title":"planning: gate1"}]' });
  assert.equal(listed.status, 0, listed.stderr);
  assert.doesNotMatch(listed.stdout, /task_1/);
  assert.match(await at.ok([GATE, 'list']), /^open\tgate1\tgate_1\ttask_1\tspec\.md$/);
  await at.ok([GATE, 'resolve', 'gate1', '--answer', 'approved']);
  assert.match(readFileSync(at.vars.MARKER, 'utf8'), /task-update --id task_1 --status completed/);
  await at.ok(['close']);
  assert.doesNotMatch(readFileSync(at.vars.MARKER, 'utf8'), /worker-release/);
});

test('a refused gate-create leaves its planning Task to the next open', async () => {
  const at = scratchRun();
  const open = [GATE, 'open', 'gate1', MATERIAL, 'spec.md'];
  assert.equal((await at.call(open, { FAKE_FAIL: 'orchestration gate-create' })).status, 1);
  assert.match(await at.ok(open), / on task_1 /);
  assert.deepEqual(at.state().planning, ['task_1']);
  assert.equal(readFileSync(at.vars.MARKER, 'utf8').match(/task-create/g)?.length, 1);
});

test('resolve finishes a planning Task whose completion failed, without sending the decision again', async () => {
  const at = scratchRun();
  const resolve = [GATE, 'resolve', 'gate1', '--answer', 'approved'];
  await at.ok([GATE, 'open', 'gate1', MATERIAL, 'spec.md']);
  assert.equal((await at.call(resolve, { FAKE_FAIL: 'orchestration task-update' })).status, 1);
  await at.refused([GATE, 'resolve', 'gate1', '--answer', 'rejected'], /already resolved with "approved"/);
  await at.ok(resolve);
  const calls = readFileSync(at.vars.MARKER, 'utf8');
  assert.equal(calls.match(/gate-resolve/g)?.length, 1);
  assert.equal(calls.match(/task-update --id task_1 --status completed/g)?.length, 2);
  await at.refused(resolve, /no open gate gate1/);
});

test('a delivery lock that cannot be opened is reported as that, not as another command', async () => {
  const at = scratchRun();
  mkdirSync(join(at.feature, 'delivery.lock.db'));
  await at.refused([GATE, 'open', 'gate1', MATERIAL, 'spec.md'], /cannot lock .*delivery\.lock\.db: /);
  const r = await at.call(['close']);
  assert.doesNotMatch(r.stderr, /still running/);
});

test('tasks that are no object are refused before a planning Task', async () => {
  const at = scratchRun();
  const state = at.state();
  await each([[], 'x', null, undefined], async (tasks) => {
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...state, tasks }));
    await at.refused([GATE, 'open', 'gate1', MATERIAL, 'spec.md'], /run\.json: tasks is not an object/);
  });
});

test('a refused planning Task or a malformed planning list opens no gate', async () => {
  const at = scratchRun();
  const open = [GATE, 'open', 'gate1', MATERIAL, 'spec.md'];
  const failed = await at.call(open, { FAKE_FAIL: 'orchestration task-create' });
  assert.equal(failed.status, 1);
  assert.equal(at.state().gates, undefined);
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...at.state(), planning: 'x' }));
  await at.refused(open, /run\.json: planning/);
});

/** A run with a completed worker Task `task_1`, and the calls Orca got about it. */
function gated() {
  const at = scratchRun();
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...at.state(), tasks: { task_1: {} } }));
  const listed = (status: string) => ({ FAKE_TASKS: JSON.stringify([{ id: 'task_1', status }]) });
  const restored = () => readFileSync(at.vars.MARKER, 'utf8').match(/task-update --id task_1 --status \w+/g) ?? [];
  const open = async (name: string, status: string) => {
    const r = await at.call([GATE, 'open', name, MATERIAL, 'spec.md'], listed(status));
    assert.equal(r.status, 0, r.stderr);
  };
  return { ...at, listed, restored, open };
}

test('resolve sets the gated Task back to the status it had when the gate opened', async () => {
  const at = gated();
  await at.open('gate2', 'completed');
  await at.ok([GATE, 'resolve', 'gate2', '--answer', 'approved']);
  assert.deepEqual(at.restored(), ['task-update --id task_1 --status completed']);
});

test('a Task stays blocked until its last gate is resolved, then gets back the status from before the first', async () => {
  await each(
    [
      ['gate1', 'gate2'],
      ['gate2', 'gate1'],
    ],
    async ([first = '', last = '']) => {
      const at = gated();
      await at.open('gate1', 'completed');
      await at.open('gate2', 'blocked');
      await at.ok([GATE, 'resolve', first, '--answer', 'approved']);
      await at.ok([GATE, 'resolve', last, '--answer', 'approved']);
      assert.deepEqual(at.restored(), ['task-update --id task_1 --status blocked', 'task-update --id task_1 --status completed']);
    },
  );
});

test('a gate on a Task whose status Orca does not list is refused before gate-create', async () => {
  const at = gated();
  const open = [GATE, 'open', 'gate2', MATERIAL, 'spec.md'];
  await each([{ FAKE_EMPTY: 'orchestration task-list' }, at.listed('')], async (env) => {
    const r = await at.call(open, env);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /orca lists no status for task_1/);
  });
  assert.equal(at.state().gates, undefined);
  assert.doesNotMatch(readFileSync(at.vars.MARKER, 'utf8'), /gate-create/);
});

test('a failed restore says so, and a rerun finishes it without sending the decision again', async () => {
  const at = gated();
  const resolve = [GATE, 'resolve', 'gate2', '--answer', 'approved'];
  await at.open('gate2', 'completed');
  const failed = await at.call(resolve, { FAKE_FAIL: 'orchestration task-update' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /gate2 is resolved, but task_1 is not back to completed; run team gate resolve gate2 again/);
  await at.refused([GATE, 'resolve', 'gate2', '--answer', 'rejected'], /already resolved with "approved"/);
  await at.ok(resolve);
  assert.equal(readFileSync(at.vars.MARKER, 'utf8').match(/gate-resolve/g)?.length, 1);
  assert.equal(at.restored().length, 2);
  await at.refused(resolve, /no open gate gate2/);
});

test('a task-list that fails opens no gate', async () => {
  const at = gated();
  const failed = await at.call([GATE, 'open', 'gate2', MATERIAL, 'spec.md'], { FAKE_FAIL: 'orchestration task-list' });
  assert.equal(failed.status, 1);
  assert.equal(at.state().gates, undefined);
  assert.doesNotMatch(readFileSync(at.vars.MARKER, 'utf8'), /gate-create/);
});
