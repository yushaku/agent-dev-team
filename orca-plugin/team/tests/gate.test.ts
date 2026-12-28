import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { parseYaml } from '../config/yaml.ts';
import { updateState } from '../state/store.ts';
import { scratch, team } from './fixture.ts';

const GATE = 'gate';
const MATERIAL = '--material';
const run = (at: ReturnType<typeof scratch>, ...args: string[]) => spawnSync(team, args, { cwd: at.repo, env: at.vars, encoding: 'utf8' });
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

void test('open, list and resolve a gate on the latest Task', () => {
  const at = scratch();
  const opened = run(at, GATE, 'open', 'gate1', MATERIAL, 'spec.md');
  assert.equal(opened.stdout, 'gate gate1 opened: gate_1 on task_1 (material spec.md)\n');
  assert.equal(run(at, GATE, 'x', 'resolve', 'gate1', '--answer', '- yes').status, 0);
  assert.equal(run(at, GATE, 'list').stdout, 'resolved\tgate1\tgate_1\ttask_1\tspec.md\n');
});

void test('gate refusals leave run.json unchanged', () => {
  const at = scratch();
  run(at, GATE, 'open', 'gate1', MATERIAL, 'a.md');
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
  for (const [args, message] of cases) {
    const r = run(at, GATE, ...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, message);
  }
  assert.deepEqual(at.state(), before);
});

void test('a task that is not a record in run.json is refused before Orca', () => {
  const at = scratch();
  for (const task of ['constructor', '__proto__', 'toString']) {
    const r = run(at, GATE, 'open', 'g', '--task', task, MATERIAL, 'a');
    assert.equal(r.status, 1, task);
    assert.match(r.stderr, /not in run\.json/);
  }
  assert.ok(!existsSync(at.vars.MARKER));
});

void test('a Task whose record is not an object is refused before Orca, named or by default', () => {
  const at = scratch();
  for (const record of [null, 'x', 1, true, []]) {
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ workspace: { path: at.repo }, tasks: { task_1: {}, task_2: record } }));
    for (const selection of [['--task', 'task_2'], []]) {
      const r = run(at, GATE, 'open', 'g', ...selection, MATERIAL, 'a');
      assert.equal(r.status, 1, `${JSON.stringify(record)} ${selection.join(' ')}`);
      assert.match(r.stderr, /task_2 not in run\.json/);
    }
  }
  assert.ok(!existsSync(at.vars.MARKER));
});

void test('a quoted scalar with escaped quotes and a colon stays a scalar', () => {
  const at = scratch();
  const yaml = 'verify:\n  - "echo \\"status: &ready\\""\n  - "a \\"b: |\\" # c"\nk: ["x \\", y: &z"]\n';
  writeFileSync(join(at.repo, '.team/config.yaml'), yaml);
  const r = run(at, GATE, 'list');
  assert.equal(r.stderr, '');
  assert.equal(r.status, 0);
  assert.deepEqual(parseYaml(yaml), { verify: ['echo \\"status: &ready\\"', 'a \\"b: |\\" # c'], k: ['x \\", y: &z'] });
});

void test('malformed gate records are refused before Orca and the file is kept', () => {
  const at = scratch();
  const file = join(at.feature, 'run.json');
  for (const bad of [{ oldGate: { status: 'open' } }, 'x', null, [{ status: 'open' }], [null]]) {
    const before = JSON.stringify({ workspace: { path: at.repo }, tasks: { task_1: {} }, gates: bad });
    writeFileSync(file, before);
    for (const args of [['open', 'sample', MATERIAL, 'spec.md'], ['resolve', 'sample', '--answer', 'y'], ['list']]) {
      const r = run(at, GATE, ...args);
      assert.equal(r.status, 1, `${JSON.stringify(bad)} ${args.join(' ')}`);
      assert.match(r.stderr, /run\.json: gates/);
    }
    assert.equal(readFileSync(file, 'utf8'), before);
  }
  assert.ok(!existsSync(at.vars.MARKER));
});

void test('list refuses any further argument', () => {
  const at = scratch();
  for (const extra of ['--bogus', 'more', '--constructor=x', '--toString', '--__proto__=x']) {
    const r = run(at, GATE, 'list', extra);
    assert.equal(r.status, 1, extra);
    assert.match(r.stderr, new RegExp(`gate list: unknown ${extra}`));
  }
});

void test('a config outside the YAML subset is refused with its line', () => {
  const at = scratch();
  for (const [yaml, line] of [
    ['a: 1\nb: &x 2\n', 2],
    ['a: |\n  text\n', 1],
    ['l:\n  - &x k: v\n', 2],
    ['items:\n  - "name": &x value\n', 2],
    ['items:\n  - "name": |\n', 2],
  ] as const) {
    writeFileSync(join(at.repo, '.team/config.yaml'), yaml);
    const r = run(at, GATE, 'list');
    assert.equal(r.status, 1, yaml);
    assert.match(r.stderr, new RegExp(`cannot read .*config\\.yaml: line ${String(line)}: unsupported YAML`));
  }
});

void test('a gate open and a second writer at the same time both survive', async () => {
  const at = scratch();
  const child = spawn(team, [GATE, 'open', 'gate1', MATERIAL, 'a'], { cwd: at.repo, env: { ...at.vars, FAKE_SLEEP: '1' } });
  const exit = once(child, 'exit');
  await appears(at.vars.MARKER, child);
  updateState(at.feature, (state) => ({ ...state, second: true }));
  assert.deepEqual(await exit, [0, null]);
  assert.equal(at.state().second, true);
  assert.equal(gates(at.state()).length, 1);
});

void test('a killed lock holder does not block the next writer', async () => {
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
