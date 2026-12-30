import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mock } from 'node:test';
import { assert, mountWorker, test } from 'orca/testing';
import { openSqliteStore } from 'team-cli/adapters/sqlite-store';
import type { EventType, NewEvent } from 'team-cli/domain/events';
import { appendTelemetry, telemetryDbPath, type Span } from 'telemetry';
import type { RunDetail, RunSummary, ProjectFailure, ProjectTotals } from './protocol.ts';
import type * as Source from './worker.ts';

// The built worker, which the manifest runs: Orca refuses a bare import from the plugin's own sources.
const bundle: string = '../dist/worker.js';
const main = (await import(bundle)) as typeof Source;

const AT = Date.UTC(2026, 0, 1);
const minute = (n: number) => AT + n * 60_000;
const since = (ms: number) => (ms - AT) / 60_000;

/** An event and the minute it was recorded. */
type Step = [at: number, type: EventType, data: NewEvent['data'], traceId?: string];

const started: Step = [0, 'run.started', {}];
const planned: Step = [3, 'tickets.planned', { tickets: [{ no: 1 }] }];
const dispatched = (at: number, task: string, role: string, round = 1, attempt = 1): Step => [
  at,
  'task.dispatched',
  { ticket: '01', role, round, attempt, orca_task_id: task, dispatch_id: `d-${task}`, catalog: 'claude-work' },
  `trace-${task}`,
];
const reported = (at: number, task: string, verdict: string, traceId?: string): Step => [at, 'report.submitted', { orca_task_id: task, verdict }, traceId];
const gate = (at: number, type: 'gate.opened' | 'gate.resolved', name: string): Step => [at, type, { gate: name, approved: true }];

let serial = 0;
/** One command's span: only what the events lack. */
function span(project: string, attributes: Span['attributes'], extra: Partial<Span> = {}): Span {
  const id = String(++serial);
  return {
    traceId: id,
    spanId: id,
    name: 'team command',
    kind: 'internal',
    startNs: 1n,
    endNs: 1n,
    status: { code: 'ok' },
    attributes: { 'team.project': project, 'team.feature': 'f', 'team.run_id': 'run-1', ...attributes },
    links: [],
    events: [],
    ...extra,
  };
}

/** One ledger call: the minute it was made and its input tokens, at claude-sonnet-5-6's $2 per million. */
type Call = [at: number, fresh: number, model?: string];

const calls = (list: Call[]) =>
  list.map(([at, fresh, model = 'claude-sonnet-5-6']) => ({
    ts: minute(at) / 1000,
    model,
    key: null,
    kind: 'call',
    tokens: { fresh, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 },
  }));

/** The agent ledger's projected sessions in `home`, claude's unless `codex` names them. */
function ledger(home: string, claude: Record<string, Call[]>, codex: Record<string, Call[]> = {}) {
  const db = new DatabaseSync(join(home, 'ledger.sqlite'));
  db.exec('CREATE TABLE dashboard_sessions(version INTEGER, sid TEXT, data TEXT)');
  for (const [agent, sessions] of Object.entries({ claude, codex })) {
    for (const [id, list] of Object.entries(sessions)) {
      db.prepare('INSERT INTO dashboard_sessions VALUES (16, ?, ?)').run(id, JSON.stringify({ id, agent, spans: calls(list) }));
    }
  }
  db.close();
}

/** A span that says which session its command ran in. */
const ran = (session: string) => ({ 'team.agent': 'claude', 'team.session_id': session });

/** A worker over a project whose store holds `steps`, and a telemetry store holding `spans`; it is minute 60. */
async function over(steps: Step[], spans: (project: string) => Span[] = (project) => [span(project, {})], config = '') {
  const home = mkdtempSync(join(tmpdir(), 'plugin2-'));
  const project = join(home, 'repo');
  process.env['AGENT_TELEMETRY_HOME'] = home;
  process.env['AGENT_LEDGER_HOME'] = home;
  const store = openSqliteStore(join(project, '.team', 'team.db'));
  if (config) {
    writeFileSync(join(project, '.team', 'config.yaml'), config);
  }
  mock.timers.enable({ apis: ['Date'], now: AT });
  const record = (more: Step[], runId = 'run-1', feature = 'f') => {
    for (const [at, type, data, traceId] of more) {
      mock.timers.setTime(minute(at));
      store.append([{ type, v: 1, feature, runId, actor: 'orchestrator', data, ...(traceId && { traceId }) }]);
    }
    mock.timers.setTime(minute(60));
  };
  record(steps);
  const written = spans(project);
  if (written.length) {
    const batch = { resource: { 'service.name': 'team-cli' }, spans: written };
    assert.deepEqual(appendTelemetry(telemetryDbPath(process.env), batch), { ok: true });
  }
  const worker = await mountWorker(main);
  const detail = async () => worker.request<string>('telemetry.run', { project, feature: 'f', runId: 'run-1' }) as Promise<RunDetail | null>;
  return {
    worker,
    home,
    project,
    record,
    detail,
    list: async () => worker.request<string>('telemetry.runs') as Promise<{ runs: RunSummary[]; projects: ProjectTotals[]; failed: ProjectFailure[] }>,
    /** The one ticket's bars: kind, round, attempt, from, to, verdict, running. */
    bars: async () => (await detail())?.tickets[0]?.dispatches.map((d) => [d.kind, d.round, d.attempt, since(d.startMs), since(d.endMs), d.verdict, d.running]),
    close: async () => {
      await worker.deactivate();
      store.close();
      mock.timers.reset();
      rmSync(home, { recursive: true, force: true });
    },
  };
}

const closedRun: Step[] = [
  started,
  gate(1, 'gate.opened', 'gate1'),
  gate(3, 'gate.resolved', 'gate1'),
  planned,
  dispatched(4, 't1', 'builder'),
  reported(10, 't1', 'implemented'),
  dispatched(12, 't2', 'reviewer'),
  reported(15, 't2', 'changes requested'),
  dispatched(17, 't3', 'builder', 2),
  reported(25, 't3', 'implemented'),
  [30, 'run.closed', {}],
];

void test('a Run becomes Ticket timelines with durations, fix rounds, attempts and gate waits', async () => {
  const store = await over(closedRun, (project) => [span(project, { 'team.agent': 'claude', 'team.model': 'sonnet' }, { traceId: 'trace-t1' })]);
  const detail = await store.detail();
  assert.ok(detail);
  assert.deepEqual(detail.gates, [{ gate: 'gate1', startMs: minute(1), endMs: minute(3), running: false }]);
  assert.deepEqual(await store.bars(), [
    ['build', 1, 1, 4, 10, 'implemented', false],
    ['review', 1, 1, 12, 15, 'changes requested', false],
    ['fix', 2, 1, 17, 25, 'implemented', false],
  ]);
  const [ticket] = detail.tickets;
  assert.ok(ticket);
  const [build] = ticket.dispatches;
  assert.deepEqual([build.agent, build.model, build.catalog], ['claude', 'sonnet', 'claude-work']);
  assert.deepEqual([ticket.fixRounds, ticket.attempts, ticket.workerMs / 60_000], [1, 3, 17]);
  assert.deepEqual(ticket.usage, { tokens: null, costUsd: null, unknown: 3 }, 'no usage source: empty, never zero');
  assert.deepEqual([detail.run.startMs, detail.run.endMs, detail.run.running, detail.run.tickets], [minute(0), minute(30), false, 1]);
  await store.close();
});

void test('a recorded report counts although its command failed; a refused submit changes nothing', async () => {
  const failed = { status: { code: 'error' as const } };
  const steps = [started, planned, dispatched(4, 't1', 'builder'), reported(9, 't1', 'implemented', 'sent'), dispatched(10, 't2', 'reviewer')];
  const store = await over(steps, (project) => [
    // Recorded, then worker_done could not be sent.
    span(project, {}, { ...failed, traceId: 'sent' }),
    // Refused: no event.
    span(project, { 'team.verdict': 'pass' }, { ...failed, links: [{ traceId: 'trace-t2', spanId: '1' }] }),
  ]);
  assert.deepEqual(await store.bars(), [
    ['build', 1, 1, 4, 9, 'implemented', false],
    ['review', 1, 1, 10, 60, null, true],
  ]);
  await store.close();
});

void test('a repeated dispatch command is one attempt; a linked retry without attributes still names the session', async () => {
  const steps = [started, planned, dispatched(4, 't1', 'builder'), reported(13, 't1', 'implemented')];
  const store = await over(steps, (project) => [
    span(project, { 'team.dispatch_id': 'd-t1' }, { traceId: 'trace-t1' }),
    span(project, { 'team.dispatch_id': 'd-t1' }),
    span(project, ran('s1'), { links: [{ traceId: 'trace-t1', spanId: '1' }] }),
  ]);
  ledger(store.home, { s1: [[5, 500_000]] });
  const detail = await store.detail();
  assert.deepEqual([detail?.run.attempts, detail?.run.workerMs, detail?.run.usage], [1, 9 * 60_000, { tokens: 500_000, costUsd: 1, unknown: 0 }]);
  await store.close();
});

void test('an earlier attempt stays open until its own late report', async () => {
  const store = await over([started, planned, dispatched(4, 't1', 'builder'), dispatched(6, 't2', 'builder', 1, 2)]);
  assert.deepEqual(await store.bars(), [
    ['build', 1, 1, 4, 60, null, true],
    ['build', 1, 2, 6, 60, null, true],
  ]);
  store.record([reported(8, 't2', 'implemented'), reported(11, 't1', 'failed')]);
  assert.deepEqual(await store.bars(), [
    ['build', 1, 1, 4, 11, 'failed', false],
    ['build', 1, 2, 6, 8, 'implemented', false],
  ]);
  await store.close();
});

void test('a role the config says reviews is a review in every round, and adds no fix round of its own', async () => {
  const steps = [
    started,
    planned,
    dispatched(4, 't1', 'builder'),
    reported(5, 't1', 'implemented'),
    dispatched(6, 't2', 'qc'),
    reported(7, 't2', 'changes requested'),
    dispatched(8, 't3', 'builder', 2),
    reported(9, 't3', 'implemented'),
    dispatched(10, 't4', 'qc', 2),
    reported(11, 't4', 'pass'),
  ];
  const store = await over(steps, undefined, 'models:\n  roles:\n    qc: { tier: work, reviews: builder }\n');
  const detail = await store.detail();
  assert.deepEqual(
    detail?.tickets[0]?.dispatches.map((d) => [d.kind, d.round]),
    [
      ['build', 1],
      ['review', 1],
      ['fix', 2],
      ['review', 2],
    ],
  );
  assert.equal(detail.run.fixRounds, 1);
  await store.close();
});

void test('overlapping gates each end at their own answer', async () => {
  const store = await over([
    started,
    gate(1, 'gate.opened', 'gate1'),
    gate(2, 'gate.opened', 'gate2'),
    gate(5, 'gate.resolved', 'gate2'),
    gate(9, 'gate.resolved', 'gate1'),
  ]);
  assert.deepEqual(
    (await store.detail())?.gates.map((g) => [g.gate, since(g.startMs), since(g.endMs)]),
    [
      ['gate1', 1, 9],
      ['gate2', 2, 5],
    ],
  );
  await store.close();
});

void test('dispatches sharing a session split its spend by time, across Runs; a dispatch without usage is unknown', async () => {
  const store = await over(closedRun, (project) => [
    span(project, ran('s1'), { traceId: 'trace-t1' }),
    // Learnt later, on a span event.
    span(project, {}, { traceId: 'trace-t2', events: [{ timeNs: 1n, name: 'session', attributes: ran('s2') }] }),
    // The fix round went to the first builder's session.
    span(project, ran('s1'), { traceId: 'trace-t3' }),
    span(project, ran('s1'), { traceId: 'trace-t4' }),
  ]);
  store.record([[40, 'run.started', {}]], 'run-2', 'g');
  store.record([dispatched(41, 't4', 'builder')], 'run-2', 'g');
  ledger(store.home, {
    // Before the first dispatch, during it, after its report, in the fix round, after the close, and in the next Run.
    s1: [
      [3, 100_000],
      [6, 200_000],
      [11, 300_000],
      [17, 400_000],
      [35, 800_000],
      [45, 1_000_000],
    ],
  });
  const detail = await store.detail();
  assert.deepEqual(
    detail?.tickets[0]?.dispatches.map((d) => d.usage),
    [{ tokens: 200_000, costUsd: 0.4 }, null, { tokens: 400_000, costUsd: 0.8 }],
  );
  assert.deepEqual(detail.run.usage, { tokens: 600_000, costUsd: 0.4 + 0.8, unknown: 1 });
  const { runs, projects } = await store.list();
  assert.deepEqual(
    runs.map((run) => [run.runId, run.running, run.usage.tokens]),
    [
      ['run-2', true, 1_000_000],
      ['run-1', false, 600_000],
    ],
  );
  const total = { tokens: 1_600_000, costUsd: 3.2, unknown: 1 };
  assert.deepEqual(projects, [{ project: store.project, runs: 2, workerMs: 36 * 60_000, fixRounds: 1, attempts: 4, usage: total }]);
  await store.close();
});

void test('a dispatch that never reported spends until its Run closed', async () => {
  const steps: Step[] = [started, planned, dispatched(4, 't1', 'builder'), [10, 'run.closed', {}]];
  const store = await over(steps, (project) => [span(project, ran('s1'), { traceId: 'trace-t1' })]);
  ledger(store.home, {
    s1: [
      [3, 100_000],
      [9, 500_000],
      [11, 300_000],
    ],
  });
  assert.deepEqual((await store.detail())?.run.usage, { tokens: 500_000, costUsd: 1, unknown: 0 });
  await store.close();
});

void test('two agents may use one session id: neither cuts the other off', async () => {
  const steps = [
    started,
    planned,
    dispatched(4, 't1', 'builder'),
    dispatched(6, 't2', 'reviewer'),
    reported(10, 't1', 'implemented'),
    reported(12, 't2', 'pass'),
  ];
  const store = await over(steps, (project) => [
    span(project, ran('s1'), { traceId: 'trace-t1' }),
    span(project, { 'team.agent': 'codex', 'team.session_id': 's1' }, { traceId: 'trace-t2' }),
  ]);
  ledger(store.home, { s1: [[8, 500_000]] }, { s1: [[11, 250_000]] });
  assert.deepEqual(
    (await store.detail())?.tickets[0]?.dispatches.map((d) => d.usage?.tokens),
    [500_000, 250_000],
  );
  await store.close();
});

void test('an unpriced model leaves the cost unknown; no ledger, or one that cannot be read, leaves everything unknown', async () => {
  const steps = [started, planned, dispatched(4, 't1', 'builder'), reported(9, 't1', 'implemented')];
  const store = await over(steps, (project) => [span(project, ran('s1'), { traceId: 'trace-t1' })]);
  const usage = async () => (await store.detail())?.run.usage;
  const nothing = { tokens: null, costUsd: null, unknown: 1 };
  assert.deepEqual(await usage(), nothing);
  writeFileSync(join(store.home, 'ledger.sqlite'), 'not a database');
  assert.deepEqual(await usage(), nothing);
  rmSync(join(store.home, 'ledger.sqlite'));
  ledger(store.home, { s1: [[5, 10, 'mystery-1']] });
  assert.deepEqual(await usage(), { tokens: 10, costUsd: null, unknown: 1 });
  await store.close();
});

void test('no telemetry and no such Run answer empty; an agent status change tells the panel', async () => {
  const store = await over([], () => []);
  assert.deepEqual(await store.list(), { runs: [], projects: [], failed: [] });
  assert.equal(await store.detail(), null);
  await store.worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p', state: 'done', receivedAt: 1 });
  assert.deepEqual(store.worker.posts, [{ event: 'telemetry.changed', payload: {} }]);
  assert.deepEqual(store.worker.refusals, []);
  await store.close();
});

void test('a span that names its project on the resource, and a linked retry without Run facts, enrich list and detail alike', async () => {
  const steps = [started, planned, dispatched(4, 't1', 'builder'), reported(9, 't1', 'implemented')];
  const store = await over(steps, () => []);
  const bare = (attributes: Span['attributes'], extra: Partial<Span>) => span('', {}, { ...extra, attributes });
  const batch = {
    resource: { 'service.name': 'team-cli', 'team.project': store.project },
    spans: [bare({ 'team.agent': 'claude' }, { traceId: 'trace-t1' }), bare({ 'team.session_id': 's1' }, { links: [{ traceId: 'trace-t1', spanId: '1' }] })],
  };
  assert.deepEqual(appendTelemetry(telemetryDbPath(process.env), batch), { ok: true });
  ledger(store.home, { s1: [[5, 500_000]] });
  const usage = { tokens: 500_000, costUsd: 1, unknown: 0 };
  assert.deepEqual((await store.list()).runs[0]?.usage, usage);
  const detail = await store.detail();
  assert.deepEqual([detail?.run.usage, detail?.tickets[0]?.dispatches[0]?.agent], [usage, 'claude']);
  await store.close();
});

for (const voiding of [planned, dispatched(4, 't1', 'builder')]) {
  void test(`${voiding[1]} ends a gate2 wait; the next opening is a wait of its own`, async () => {
    const [, type, data] = voiding;
    const store = await over([started, gate(2, 'gate.opened', 'gate2'), [4, type, data], gate(8, 'gate.opened', 'gate2'), gate(10, 'gate.resolved', 'gate2')]);
    assert.deepEqual(
      (await store.detail())?.gates.map((g) => [since(g.startMs), since(g.endMs), g.running]),
      [
        [2, 4, false],
        [8, 10, false],
      ],
    );
    await store.close();
  });
}

void test('a gate opened and work sent out after the close, as older builds allowed, are not shown', async () => {
  const store = await over([
    started,
    gate(2, 'gate.opened', 'gate2'),
    gate(3, 'gate.resolved', 'gate2'),
    [4, 'run.closed', {}],
    gate(6, 'gate.opened', 'gate1'),
    dispatched(7, 't1', 'builder'),
  ]);
  const detail = await store.detail();
  assert.equal(detail?.run.running, false);
  assert.deepEqual(
    detail.gates.map((g) => [g.gate, since(g.startMs), since(g.endMs), g.running]),
    [['gate2', 2, 3, false]],
  );
  assert.equal(detail.run.attempts, 0);
  await store.close();
});

void test('a planned ticket with no work yet is a ticket with an empty timeline', async () => {
  const two: Step = [3, 'tickets.planned', { tickets: [{ no: 1 }, { no: 2 }] }];
  const store = await over([started, two]);
  assert.equal((await store.list()).runs[0]?.tickets, 2);
  store.record([dispatched(4, 't1', 'builder')]);
  const detail = await store.detail();
  assert.equal(detail?.run.tickets, 2);
  const waiting = detail.tickets[1];
  assert.deepEqual([waiting.ticket, waiting.dispatches, waiting.attempts, waiting.workerMs], ['02', [], 0, 0]);
  await store.close();
});

void test('a project that cannot be read is named and hides no other', async () => {
  const store = await over([started], (project) => [span(project, {}), span(join(project, '..', 'broken'), {})]);
  const broken = join(store.project, '..', 'broken');
  mkdirSync(join(broken, '.team'), { recursive: true });
  writeFileSync(join(broken, '.team', 'team.db'), 'not a database');
  const { runs, failed } = await store.list();
  assert.deepEqual([runs.map((run) => run.project), failed.map((f) => f.project)], [[store.project], [broken]]);
  await store.close();
});
