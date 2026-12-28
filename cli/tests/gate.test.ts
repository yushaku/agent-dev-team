import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseYaml } from '../config/yaml.ts';
import { updateState } from '../state/store.ts';
import { each, exec, scratch, team, test } from './fixture.ts';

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
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ workspace: { path: at.repo }, tasks: { task_1: {}, task_2: record } }));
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
    const before = JSON.stringify({ workspace: { path: at.repo }, tasks: { task_1: {} }, gates: bad });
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
