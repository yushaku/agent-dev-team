import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock } from 'node:test';
import { assert, mountWorker, test } from 'orca/testing';
import type { EventType, NewEvent } from 'team-cli/domain/events';
import { appendTelemetry, exportEvents, telemetryDbPath, type Span, type StoredEvent } from 'telemetry';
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

/** A worker over a telemetry store holding `steps` as a project's exported events, and `spans`; it is minute 60. */
async function over(steps: Step[], spans: (project: string) => Span[] = () => [], reviewRoles?: string[]) {
  const home = mkdtempSync(join(tmpdir(), 'plugin2-'));
  const project = join(home, 'repo');
  process.env['AGENT_TELEMETRY_HOME'] = home;
  mock.timers.enable({ apis: ['Date'], now: AT });
  let seq = 0;
  const record = (more: Step[], runId = 'run-1', feature = 'f', of = project, roles = reviewRoles) => {
    const events: StoredEvent[] = more.map(([at, type, data, traceId]) => ({
      seq: ++seq,
      type,
      v: 1,
      feature,
      runId,
      actor: 'orchestrator',
      data,
      at: new Date(minute(at)).toISOString(),
      ...(traceId && { traceId }),
    }));
    assert.deepEqual(exportEvents(telemetryDbPath(process.env), { 'service.name': 'team-cli' }, of, events, roles), { ok: true });
  };
  record(steps);
  mock.timers.setTime(minute(60));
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
      mock.timers.reset();
      rmSync(home, { recursive: true, force: true });
    },
  };
}

const closedRun: Step[] = [
  [0, 'run.started', { objective: 'Fix the checkout crash' }],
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
  assert.equal(detail.run.objective, 'Fix the checkout crash');
  assert.equal((await store.list()).runs[0]?.objective, detail.run.objective);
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

void test('a repeated dispatch command is one attempt; a linked retry without attributes still names the agent', async () => {
  const steps = [started, planned, dispatched(4, 't1', 'builder'), reported(13, 't1', 'implemented')];
  const store = await over(steps, (project) => [
    span(project, { 'team.dispatch_id': 'd-t1' }, { traceId: 'trace-t1' }),
    span(project, { 'team.dispatch_id': 'd-t1' }),
    // Learnt later, on a span event.
    span(project, {}, { links: [{ traceId: 'trace-t1', spanId: '1' }], events: [{ timeNs: 1n, name: 'agent', attributes: { 'team.agent': 'claude' } }] }),
  ]);
  const detail = await store.detail();
  assert.deepEqual([detail?.run.attempts, detail?.run.workerMs, detail?.tickets[0]?.dispatches[0]?.agent], [1, 9 * 60_000, 'claude']);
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

void test('a role the records say reviews is a review in every round; the checkout config is not read', async () => {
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
  const store = await over(steps, undefined, ['reviewer', 'qc']);
  mkdirSync(join(store.project, '.team'), { recursive: true });
  writeFileSync(join(store.project, '.team', 'config.yaml'), 'models: 1\n');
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

void test('projects are those the events name; totals add up over their Runs', async () => {
  const store = await over(closedRun);
  store.record([[40, 'run.started', {}]], 'run-2', 'g');
  store.record([dispatched(41, 't4', 'builder')], 'run-2', 'g');
  const other = join(store.home, 'gone');
  store.record([[50, 'run.started', {}]], 'run-3', 'h', other);
  const { runs, projects, failed } = await store.list();
  assert.deepEqual(
    runs.map((run) => [run.project, run.runId, run.running]),
    [
      [other, 'run-3', true],
      [store.project, 'run-2', true],
      [store.project, 'run-1', false],
    ],
  );
  assert.deepEqual(
    projects.find(({ project }) => project === store.project),
    { project: store.project, runs: 2, workerMs: 36 * 60_000, fixRounds: 1, attempts: 4 },
  );
  assert.deepEqual(failed, []);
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

void test('a span that names its project on the resource, and a linked retry without Run facts, still say who ran it', async () => {
  const steps = [started, planned, dispatched(4, 't1', 'builder'), reported(9, 't1', 'implemented')];
  const store = await over(steps, () => []);
  const bare = (attributes: Span['attributes'], extra: Partial<Span>) => span('', {}, { ...extra, attributes });
  const batch = {
    resource: { 'service.name': 'team-cli', 'team.project': store.project },
    spans: [bare({ 'team.agent': 'claude' }, { traceId: 'trace-t1' }), bare({ 'team.model': 'sonnet' }, { links: [{ traceId: 'trace-t1', spanId: '1' }] })],
  };
  assert.deepEqual(appendTelemetry(telemetryDbPath(process.env), batch), { ok: true });
  assert.equal((await store.list()).runs[0]?.attempts, 1);
  const [dispatch] = (await store.detail())?.tickets[0]?.dispatches ?? [];
  assert.deepEqual([dispatch.agent, dispatch.model], ['claude', 'sonnet']);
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

void test('records without review roles fold with reviewer alone; the newest that has them speaks for the project', async () => {
  const store = await over([started, planned, dispatched(4, 't1', 'reviewer'), dispatched(5, 't2', 'qc')]);
  const kinds = async () => (await store.detail())?.tickets[0]?.dispatches.map((d) => d.kind);
  assert.deepEqual(await kinds(), ['review', 'build']);
  store.record([reported(6, 't2', 'pass')], 'run-1', 'f', store.project, ['reviewer', 'qc']);
  store.record([reported(7, 't1', 'pass')]);
  assert.deepEqual(await kinds(), ['review', 'review']);
  await store.close();
});

for (const [what, data] of [
  ['decode', '{'],
  ['fold', 'null'],
] as const) {
  void test(`a project whose records fail to ${what} is named and hides no other`, async () => {
    const store = await over([started]);
    const broken = join(store.home, 'broken');
    const record = {
      timeNs: 1n,
      severity: 'info' as const,
      body: 'run.started',
      attributes: { 'team.project': broken, 'team.event.seq': 1, 'team.event.type': 'run.started', 'team.event.data': data },
    };
    assert.deepEqual(appendTelemetry(telemetryDbPath(process.env), { resource: {}, logs: [record] }), { ok: true });
    const { runs, failed } = await store.list();
    assert.deepEqual([runs.map((run) => run.project), failed.map((f) => f.project)], [[store.project], [broken]]);
    await store.close();
  });
}
