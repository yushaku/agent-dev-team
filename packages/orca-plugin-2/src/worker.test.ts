import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert, mountWorker, test } from 'orca/testing';
import { appendTelemetry, telemetryDbPath, type Attributes, type Span } from './telemetry/index.ts';
import type { RunDetail, RunSummary, ProjectTotals } from './protocol.ts';
import * as main from './worker.ts';

const RUN = { project: '/repo', feature: 'f', runId: 'run-1' };
const AT = Date.UTC(2026, 0, 1);
const minute = (n: number) => AT + n * 60_000;

let serial = 0;
/** One command's span, `from` and `to` in minutes. */
function command(name: string, from: number, attributes: Attributes = {}, extra: Partial<Span> = {}): Span {
  const id = String(++serial);
  return {
    traceId: id,
    spanId: id,
    name: `team ${name}`,
    kind: 'internal',
    startNs: BigInt(minute(from)) * 1_000_000n,
    endNs: BigInt(minute(from)) * 1_000_000n,
    status: { code: 'ok' },
    attributes: { 'team.project': RUN.project, 'team.feature': RUN.feature, 'team.run_id': RUN.runId, ...attributes },
    links: [],
    events: [],
    ...extra,
  };
}
const work = (ticket: string, role: string, round = 1, attempt = 1): Attributes => ({
  'team.ticket': ticket,
  'team.role': role,
  'team.round': round,
  'team.attempt': attempt,
});

/** A worker over a store holding `spans`. */
async function over(spans: Span[]) {
  const home = mkdtempSync(join(tmpdir(), 'plugin2-'));
  process.env['AGENT_TELEMETRY_HOME'] = home;
  if (spans.length) {
    assert.deepEqual(appendTelemetry(telemetryDbPath(process.env), { resource: { 'service.name': 'team-cli' }, spans }), { ok: true });
  }
  const worker = await mountWorker(main);
  return {
    worker,
    list: async () => worker.request<string>('telemetry.runs') as Promise<{ runs: RunSummary[]; projects: ProjectTotals[] }>,
    detail: async () => worker.request<string>('telemetry.run', RUN) as Promise<RunDetail | null>,
    close: async () => {
      await worker.deactivate();
      rmSync(home, { recursive: true, force: true });
    },
  };
}

const closedRun = () => [
  command('init', 0),
  command('gate open', 1),
  command('gate resolve', 3),
  command('dispatch', 4, { ...work('01', 'builder'), 'team.catalog': 'claude-work', 'team.agent': 'claude', 'team.model': 'sonnet', 'team.session_id': 's1' }),
  command('submit', 10, { ...work('01', 'builder'), 'team.verdict': 'implemented' }),
  command('submit', 11, { ...work('01', 'builder'), 'team.verdict': 'implemented' }),
  command('dispatch', 12, work('01', 'reviewer')),
  command('submit', 15, { ...work('01', 'reviewer'), 'team.verdict': 'changes' }),
  // Refused: it started no worker.
  command('dispatch', 16, work('01', 'builder', 2), { status: { code: 'error' } }),
  // Its session is learnt later.
  command('dispatch', 17, work('01', 'builder', 2), {
    events: [{ timeNs: 1n, name: 'session', attributes: { 'team.session_id': 's2' } }],
  }),
  // The first attempt never reported: the second replaced it.
  command('dispatch', 19, work('01', 'builder', 2, 2)),
  command('submit', 25, { ...work('01', 'builder', 2, 2), 'team.verdict': 'implemented', 'team.session_id': 's3' }),
  command('close', 30),
];

void test('a Run becomes Ticket timelines with durations, fix rounds, attempts and gate waits', async () => {
  main.setUsageSource(() => void 0);
  const store = await over(closedRun());
  const detail = await store.detail();
  assert.ok(detail);
  assert.deepEqual(detail.gates, [{ ticket: null, startMs: minute(1), endMs: minute(3), running: false }]);
  const [ticket] = detail.tickets;
  assert.ok(ticket);
  assert.deepEqual(
    ticket.dispatches.map((d) => [d.kind, d.round, d.attempt, (d.startMs - AT) / 60_000, (d.endMs - AT) / 60_000, d.verdict, d.running]),
    [
      ['build', 1, 1, 4, 10, 'implemented', false],
      ['review', 1, 1, 12, 15, 'changes', false],
      ['fix', 2, 1, 17, 19, null, false],
      ['fix', 2, 2, 19, 25, 'implemented', false],
    ],
  );
  assert.equal(ticket.dispatches[0].model, 'sonnet');
  assert.deepEqual([ticket.fixRounds, ticket.attempts, ticket.workerMs / 60_000], [1, 4, 17]);
  assert.deepEqual(ticket.usage, { tokens: null, costUsd: null, unknown: 4 }, 'no usage source: empty, never zero');
  assert.deepEqual([detail.run.startMs, detail.run.endMs, detail.run.running, detail.run.tickets], [minute(0), minute(30), false, 1]);
  await store.close();
});

void test('usage adds up per dispatch, Ticket, Run and project; unknown stays unknown', async () => {
  const sessions: Record<string, { tokens: number; costUsd: number | null }> = {
    s1: { tokens: 100, costUsd: 0.5 },
    s2: { tokens: 10, costUsd: null },
  };
  main.setUsageSource((sessionId) => sessions[sessionId]);
  const store = await over([...closedRun(), command('init', 40, { 'team.run_id': 'run-2' })]);
  const detail = await store.detail();
  assert.ok(detail);
  assert.deepEqual(
    detail.tickets[0].dispatches.map((d) => d.usage),
    [sessions['s1'], null, sessions['s2'], null],
  );
  const total = { tokens: 110, costUsd: 0.5, unknown: 3 };
  assert.deepEqual(detail.tickets[0].usage, total);
  assert.deepEqual(detail.run.usage, total);
  const { runs, projects } = await store.list();
  assert.deepEqual(
    runs.map((run) => [run.runId, run.running]),
    [
      ['run-2', true],
      ['run-1', false],
    ],
  );
  assert.deepEqual(projects, [{ project: '/repo', runs: 2, workerMs: 17 * 60_000, fixRounds: 1, attempts: 4, usage: total }]);
  await store.close();
});

void test('a worker and a gate still waiting run until now; each re-read sees new rows', async () => {
  const store = await over([command('gate open', 0), command('dispatch', 1, work('02', 'builder'))]);
  const detail = await store.detail();
  assert.deepEqual([detail?.gates[0].running, detail?.tickets[0].dispatches[0].running], [true, true]);
  assert.ok((detail?.tickets[0].workerMs ?? 0) > 0);
  appendTelemetry(telemetryDbPath(process.env), { resource: {}, spans: [command('submit', 5, work('02', 'builder'))] });
  assert.equal((await store.detail())?.tickets[0].dispatches[0].running, false);
  await store.close();
});

void test('no store and no such Run answer empty; an agent status change tells the panel', async () => {
  const store = await over([]);
  assert.deepEqual(await store.list(), { runs: [], projects: [] });
  assert.equal(await store.detail(), null);
  await store.worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p', state: 'done', receivedAt: 1 });
  assert.deepEqual(store.worker.posts, [{ event: 'telemetry.changed', payload: {} }]);
  assert.deepEqual(store.worker.refusals, []);
  await store.close();
});
