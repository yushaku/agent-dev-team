// `team gate resolve` from argv to the recorded events, on a real store with a fake Orca and Git.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { noTracker, scriptHooks } from '../adapters/integrations.ts';
import { openSqliteStore } from '../adapters/sqlite-store.ts';
import { noopTelemetry } from '../adapters/telemetry-noop.ts';
import { defaultConfig, type ProjectConfig } from '../domain/config.ts';
import type { NewEvent, TeamEvent } from '../domain/events.ts';
import { runApp } from '../shell/app.ts';
import type { Deps } from '../shell/deps.ts';

type Result = { readonly code: number; readonly out: string; readonly err: string };
type Team = {
  /** Runs one command line. */
  readonly team: (...argv: string[]) => Promise<Result>;
  /** Appends an event a command that does not exist yet would record; returns the feature's events. */
  readonly record: (...events: Pick<NewEvent, 'type' | 'data'>[]) => Promise<readonly TeamEvent[]>;
};

/** A feature `f` after `team init`. */
async function onFeature(work: (team: Team) => Promise<void>, policies: ProjectConfig['policies'] = {}): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'team-gate-'));
  const notUsed = () => Promise.reject(new Error('not used'));
  const team: Team['team'] = async (...argv) => {
    const out: string[] = [];
    const err: string[] = [];
    const deps: Deps = {
      cwd: dir,
      featureFromEnv: 'f',
      git: {
        worktree: () => Promise.resolve(dir),
        commonDir: () => Promise.resolve(join(dir, '.git')),
        branch: () => Promise.resolve('feat/f'),
        ensureBranch: () => Promise.resolve(),
      },
      orca: { createRun: () => Promise.resolve('run_1'), tasks: () => Promise.resolve([]), ensureTask: notUsed, dispatch: notUsed },
      config: { load: () => Promise.resolve({ ...defaultConfig, policies }) },
      telemetry: noopTelemetry,
      tracker: noTracker,
      hooks: scriptHooks,
      openStore: openSqliteStore,
      io: { out: (text) => out.push(text), err: (text) => err.push(text) },
    };
    await runApp(deps, argv);
    const code = Number(process.exitCode ?? 0);
    process.exitCode = 0;
    return { code, out: out.join(''), err: err.join('') };
  };
  const record: Team['record'] = async (...events) => {
    const store = openSqliteStore(join(dir, '.git', 'team', 'team.db'));
    try {
      return await store.transaction((tx) => {
        tx.append(events.map((event) => ({ ...event, v: 1, feature: 'f', runId: 'run_1', actor: 'orchestrator' })));
        return Promise.resolve(tx.read('f'));
      });
    } finally {
      store.close();
    }
  };
  try {
    assert.equal((await team('init', 'f', '--objective', 'o')).code, 0);
    await work({ team, record });
  } finally {
    await rm(dir, { recursive: true });
  }
}

const api = '.scratch/tickets/01-api.md';
const ui = '.scratch/tickets/02-ui.md';
const flags = (tickets: string[]) => tickets.flatMap((ticket) => ['--ticket', ticket]);
const open = ({ team }: Team, gate: string) => team('gate', 'open', gate, '--material', 'm.md');
const resolve = ({ team }: Team, gate: string, ...args: string[]) => team('gate', 'resolve', gate, '--answer', 'ok', ...args);
async function approvePlan(run: Team, ...tickets: string[]): Promise<Result> {
  await open(run, 'gate1');
  return resolve(run, 'gate1', '--approve', ...flags(tickets));
}
const out = (ticket: string, role = 'builder') =>
  ({
    type: 'task.dispatched',
    data: { ticket, role, round: 1, attempt: 1, orca_task_id: `${role}-${ticket}`, dispatch_id: 'd', catalog: 'c' },
  }) as const;
const back = (ticket: string, role: string, verdict: string) =>
  ({ type: 'report.submitted', data: { orca_task_id: `${role}-${ticket}`, verdict, report_path: 'r.md' } }) as const;
const pass = (ticket: string) => [out(ticket), back(ticket, 'builder', 'implemented'), out(ticket, 'reviewer'), back(ticket, 'reviewer', 'pass')];

async function stage({ team }: Team): Promise<string> {
  return (JSON.parse((await team('status', '--json')).out) as { stage: string }).stage;
}

void test('approving gate1 records the answer and the tickets of the flags', () =>
  onFeature(async (run) => {
    const done = await approvePlan(run, `${ui}:01`, api, '10-docs.md:1,02');
    assert.deepEqual(done, { code: 0, out: 'recorded gate.resolved #3\nrecorded tickets.planned #4\nnext: team dispatch builder --ticket 01\n', err: '' });
    const [, opened, resolved, planned] = await run.record();
    assert.deepEqual(resolved.data, { gate: 'gate1', answer: 'ok', approved: true });
    assert.equal(resolved.actor, 'po');
    assert.equal(planned.idemKey, `tickets:f:${String(opened.seq)}`);
    assert.deepEqual(planned.data.tickets, [
      { no: 2, slug: 'ui', path: ui, blocked_by: [1] },
      { no: 1, slug: 'api', path: api, blocked_by: [] },
      { no: 10, slug: 'docs', path: '10-docs.md', blocked_by: [1, 2] },
    ]);
    assert.equal(await stage(run), 'building');
  }));

void test('rejecting gate1 records no tickets and goes back to planning', () =>
  onFeature(async (run) => {
    await open(run, 'gate1');
    const done = await resolve(run, 'gate1', '--reject');
    assert.equal(done.out, "recorded gate.resolved #3\nnext: revise the spec for the PO's answer (team log), then: team gate open gate1 --material <spec>\n");
    assert.deepEqual((await run.record()).at(-1)?.data, { gate: 'gate1', answer: 'ok', approved: false });
    assert.equal(await stage(run), 'planning');
  }));

void test('gate2: approved closes, rejected is for the Orchestrator to decide', () =>
  onFeature(async (run) => {
    await approvePlan(run, api);
    await run.record(...pass('01'));
    await open(run, 'gate2');
    const rejected = await resolve(run, 'gate2', '--reject');
    assert.match(rejected.out, /next: decide on the PO's answer to gate2 .*team dispatch builder --ticket <no>.*team gate open gate1/);
    assert.equal(await stage(run), 'judgement');
    await open(run, 'gate2');
    assert.match((await resolve(run, 'gate2', '--approve')).out, /next: team close\n$/);
    assert.equal(await stage(run), 'closing');
  }));

const refusals: readonly (readonly [string, string, string[], RegExp])[] = [
  ['no decision', 'gate1', flags([api]), /decision is missing\n {2}fix: pass one of --approve or --reject/],
  ['both decisions', 'gate1', ['--approve', '--reject', ...flags([api])], /exclude each other\n {2}fix: pass one of/],
  ['gate1 approved without tickets', 'gate1', ['--approve'], /needs the tickets of the plan\n {2}fix: add --ticket/],
  ['tickets on a rejection', 'gate1', ['--reject', ...flags([api])], /does not go with a rejection\n {2}fix: leave out --ticket/],
  ['tickets on gate2', 'gate2', ['--approve', ...flags([api])], /does not go with gate2\n {2}fix: leave out --ticket/],
  [
    'a file name without a number',
    'gate1',
    ['--approve', ...flags(['tickets/ui.md'])],
    /"tickets\/ui\.md" does not name a NN-slug\.md file\n {2}fix: --ticket/,
  ],
  ['a number in the directory only', 'gate1', ['--approve', ...flags(['02-x/ui.md'])], /does not name a NN-slug\.md file/],
  ['a duplicate number', 'gate1', ['--approve', ...flags([api, '01-ui.md'])], /ticket 01 is given twice: .*01-api\.md and 01-ui\.md\n {2}fix: give each/],
  ['a blocker outside the plan', 'gate1', ['--approve', ...flags([api, `${ui}:01,03`])], /ticket 02 is blocked by.*\n {2}fix: .*use numbers from: 01, 02/],
  ['a blocker that is no number', 'gate1', ['--approve', ...flags([api, `${ui}:api`])], /ticket 02 is blocked by.*not in the plan/],
  ['a colon without a blocker', 'gate1', ['--approve', ...flags([`${api}:`])], /ticket 01 is blocked by.*not in the plan/],
];

for (const [name, gate, args, message] of refusals) {
  void test(`refused, nothing recorded: ${name}`, () =>
    onFeature(async (run) => {
      await open(run, 'gate1');
      await open(run, 'gate2');
      const { code, err } = await resolve(run, gate, ...args);
      assert.equal(code, 1);
      assert.match(err, message);
      assert.equal((await run.record()).length, 3);
    }));
}

void test('refused: a gate that is not open, never opened, answered or unknown', () =>
  onFeature(async (run) => {
    const notOpen = (gate: string) => ({
      code: 1,
      out: '',
      err: `team: ${gate} is not open\n  fix: open it first: team gate open <gate1 or gate2> --material <path>\n`,
    });
    assert.deepEqual(await resolve(run, 'gate1', '--reject'), notOpen('gate1'));
    assert.deepEqual(await resolve(run, 'gate3', '--reject'), notOpen('gate3'));
    await approvePlan(run, api);
    assert.deepEqual(await resolve(run, 'gate1', '--approve', ...flags([api])), notOpen('gate1'));
  }));

void test('a reopened gate1 replaces the plan', () =>
  onFeature(async (run) => {
    await approvePlan(run, api, `${ui}:01`);
    await run.record(...pass('01'));
    const { code, out: printed, err } = await approvePlan(run, api, '03-docs.md:01');
    assert.deepEqual({ code, err }, { code: 0, err: '' });
    assert.match(printed, /recorded tickets\.planned .*\nnext: team dispatch builder --ticket 03\n$/);
  }));

const dropped = /\[plan-drops-ticket-in-flight\] the new plan drops a ticket a worker still has: 02 \(builder builder-02\)\n {2}fix: keep it/;

void test('a plan that drops a ticket in flight warns and is recorded', () =>
  onFeature(async (run) => {
    await approvePlan(run, api, ui);
    await run.record(out('02'));
    assert.equal((await approvePlan(run, api, ui)).err, '');
    const { code, err } = await approvePlan(run, api);
    assert.equal(code, 0);
    assert.match(err, dropped);
    assert.equal((await run.record()).at(-1)?.type, 'tickets.planned');
  }));

void test('a project can deny that plan, and --override passes it with the reason recorded', () =>
  onFeature(
    async (run) => {
      await approvePlan(run, api, ui);
      await run.record(out('02'));
      const denied = await approvePlan(run, api);
      assert.equal(denied.code, 1);
      assert.match(denied.err, /or --override plan-drops-ticket-in-flight --because/);
      const passed = await resolve(run, 'gate1', '--approve', ...flags([api]), '--override', 'plan-drops-ticket-in-flight', '--because', 'cut');
      assert.equal(passed.code, 0);
      assert.deepEqual((await run.record()).at(-1)?.data, { policy: 'plan-drops-ticket-in-flight', because: 'cut', command: 'gate resolve' });
    },
    { 'plan-drops-ticket-in-flight': 'deny' },
  ));
