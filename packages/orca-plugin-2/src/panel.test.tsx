import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock } from 'node:test';
import { afterEach, assert, mockHost, mount, mountWorker, test } from 'orca/testing';
import { exportEvents, telemetryDbPath, type StoredEvent } from 'telemetry';
import { detail, older, projects, run } from './fixtures.ts';
import * as panel from './panel.tsx';
import type { RunDetail, RunKey, RunSummary } from './protocol.ts';
import type * as Source from './worker.ts';

// The built worker, which the manifest runs.
const bundle: string = '../dist/worker.js';
const main = (await import(bundle)) as typeof Source;

type View = Awaited<ReturnType<typeof mount>>;

// A failed test must not leave the panel's poll timer keeping the process alive.
let mounted: View | undefined;
afterEach(() => mounted?.unmount());

/** Mounts over a worker that answers from `store`, which a test may change. */
async function open(more: Partial<{ runs: RunSummary[]; detail: RunDetail | null }> = {}) {
  const store = { runs: [run, older], detail: detail as RunDetail | null, asked: [] as string[], ...more };
  const host = mockHost({
    requests: {
      'telemetry.runs': () => ({ runs: [...store.runs], projects, failed: [{ project: '/broken', error: 'not a database' }] }),
      'telemetry.run': (key: RunKey) => {
        store.asked.push(key.runId);
        return store.detail && { ...store.detail, run: store.runs.find((r) => r.runId === key.runId) ?? store.detail.run };
      },
    },
  });
  mounted = await mount(panel, { host });
  return { store, view: mounted };
}

const text = (view: View, testId: string): string => view.find({ testId })?.text ?? '';
const line = (view: View, pattern: RegExp): boolean => view.find({ type: 'Box', text: pattern }) !== null;
const width = (view: View, testId: string): unknown => view.find({ testId })?.props['width'];

function done(view: View): void {
  assert.deepEqual(view.errors, []);
  assert.deepEqual(view.warnings, []);
}

test('the timeline has a lane per Ticket, segments by role and round, and the gates', async () => {
  const { view } = await open();
  // 48 minutes from start to now: the build runs from minute 4 to 22.
  assert.equal(width(view, 'bar:01:builder:1:1'), '38%');
  assert.equal(text(view, 'bar:01:builder:1:1'), 'B1');
  assert.equal(text(view, 'bar:01:reviewer:1:1'), 'R1');
  assert.equal(text(view, 'bar:01:builder:2:1'), 'F2');
  assert.equal(width(view, `bar:gate:gate1:${String(detail.gates[0]?.startMs)}`), '6%');
  assert.ok(view.find({ testId: `bar:gate:gate2:${String(detail.gates[1]?.startMs)}` }));
  // Attempts that overlap get their own rows, so neither hides the other.
  assert.ok(view.find({ testId: 'row:02:1' }));
  assert.equal(view.find({ testId: 'row:01:1' }), null);
  done(view);
});

test('a reopened gate and two review roles in one round each keep their own bar and row', async () => {
  const [first] = detail.tickets;
  assert.ok(first);
  const [, review] = first.dispatches;
  const again = { gate: 'gate2', startMs: review.startMs, endMs: review.endMs, running: false };
  const tickets = [{ ...first, dispatches: [review, { ...review, role: 'qc' }] }];
  const { view } = await open({ detail: { ...detail, tickets, gates: [again, ...detail.gates] } });
  assert.ok(view.find({ testId: `bar:gate:gate2:${String(again.startMs)}` }));
  assert.ok(view.find({ testId: `bar:gate:gate2:${String(detail.gates[1]?.startMs)}` }));
  for (const role of ['reviewer', 'qc']) {
    assert.ok(view.find({ testId: `bar:01:${role}:1:1` }));
    assert.ok(view.find({ testId: `time:01:${role}:1:1` }));
    assert.ok(line(view, new RegExp(`^01 review r1 \\(${role}\\), sonnet`)));
  }
  done(view);
});

test('worker duration has a bar per dispatch, longest the full width', async () => {
  const { view } = await open();
  assert.equal(width(view, 'time:02:builder:1:1'), '100%');
  assert.equal(width(view, 'time:01:builder:1:1'), '43%');
  assert.ok(line(view, /^01 build r1 \(builder\), sonnet ?18m$/));
  assert.ok(line(view, /^02 build r1 \(builder\), sonnet ?42m, running$/));
  assert.ok(line(view, /^02 build r1 attempt 2 \(builder\), sonnet ?14m, running$/));
  done(view);
});

test('fix rounds and attempts are shown per Ticket', async () => {
  const { view } = await open();
  assert.ok(line(view, /^01 ?1 fix round, 3 attempts$/));
  assert.ok(line(view, /^02 ?0 fix rounds, 2 attempts$/));
  assert.equal(width(view, 'attempts:01'), '100%');
  assert.equal(width(view, 'attempts:02'), '67%');
  done(view);
});

test('usage is one line saying it is not collected; no token or cost figure is shown', async () => {
  const { view } = await open();
  assert.ok(view.find({ text: /^Tokens and cost: usage is not collected yet\.$/ }));
  const facts = view.find({ label: 'Run totals' })?.props['items'] as { label: string; value: string }[];
  assert.deepEqual(
    facts.map(({ label, value }) => [label, value]),
    [
      ['State', 'running'],
      ['Elapsed', '48m'],
      ['Worker time', '1h 29m'],
    ],
  );
  const rows = view.find({ label: 'Project totals' })?.props['rows'] as { cells: Record<string, unknown> }[];
  assert.deepEqual(
    rows.map(({ cells }) => cells),
    [{ project: 'shop', runs: 2, time: '3h 9m' }],
  );
  done(view);
});

test('the picker shows the newest Run until another is picked', async () => {
  const { store, view } = await open();
  assert.equal(view.valueOf({ label: 'Run' }), JSON.stringify(['/work/shop', 'checkout', 'run-2']));
  await view.select({ label: 'Run' }, JSON.stringify(['/work/shop', 'search', 'run-1']));
  assert.equal(store.asked.at(-1), 'run-1');

  store.runs.unshift({ ...run, runId: 'run-3' });
  await view.post('telemetry.changed', {});
  assert.equal(store.asked.at(-1), 'run-1', 'a picked Run stays');
  done(view);
});

test('updates without a reload: every 5 s while visible and when the worker says so', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { store, view } = await open({ runs: [], detail: null });
  assert.ok(view.find({ text: /No Run recorded yet/ }) ?? view.find({ label: /No Run recorded yet/ }));
  assert.match(view.summary().join('\n'), /Cannot read \/broken: not a database/);

  store.runs.push(run);
  store.detail = detail;
  mock.timers.tick(5000);
  await view.settled();
  assert.ok(view.find({ testId: 'bar:01:builder:1:1' }));

  await view.setVisible(false);
  const before = store.asked.length;
  mock.timers.tick(5000);
  await view.settled();
  assert.equal(store.asked.length, before, 'a hidden panel does not poll');

  await view.post('telemetry.changed', {});
  assert.equal(store.asked.length, before + 1);
  done(view);
  mock.timers.reset();
});

test('exported events reach the screen through the worker: a closed Run, its fix round and a reopened gate', async () => {
  const home = mkdtempSync(join(tmpdir(), 'plugin2-panel-'));
  process.env['AGENT_TELEMETRY_HOME'] = home;
  const at = (minute: number) => Date.UTC(2026, 0, 1) + minute * 60_000;
  const task = (orca_task_id: string, role: string, round: number) => ({ ticket: '01', role, round, attempt: 1, orca_task_id });
  const steps: [number, string, StoredEvent['data']][] = [
    [0, 'run.started', {}],
    [1, 'tickets.planned', { tickets: [{ no: 1 }] }],
    [2, 'task.dispatched', task('t1', 'builder', 1)],
    [6, 'report.submitted', { orca_task_id: 't1', verdict: 'implemented' }],
    [7, 'task.dispatched', task('t2', 'reviewer', 1)],
    [9, 'report.submitted', { orca_task_id: 't2', verdict: 'pass' }],
    [10, 'gate.opened', { gate: 'gate2' }],
    [12, 'gate.resolved', { gate: 'gate2', approved: false }],
    [13, 'task.dispatched', task('t3', 'builder', 2)],
    [17, 'report.submitted', { orca_task_id: 't3', verdict: 'implemented' }],
    [20, 'gate.opened', { gate: 'gate2' }],
    [25, 'gate.resolved', { gate: 'gate2', approved: true }],
    [30, 'run.closed', {}],
  ];
  const events = steps.map(
    ([minute, type, data], index): StoredEvent => ({
      seq: index + 1,
      type,
      v: 1,
      feature: 'f',
      runId: 'run-1',
      actor: 'orchestrator',
      data,
      at: new Date(at(minute)).toISOString(),
    }),
  );
  assert.deepEqual(exportEvents(telemetryDbPath(process.env), {}, '/work/shop', events), { ok: true });
  const worker = await mountWorker(main);
  const host = mockHost({
    requests: {
      'telemetry.runs': () => worker.request<string>('telemetry.runs') as Promise<{ runs: RunSummary[]; projects: typeof projects; failed: [] }>,
      'telemetry.run': (key: RunKey) => worker.request<string>('telemetry.run', { ...key }) as Promise<RunDetail | null>,
    },
  });
  mounted = await mount(panel, { host });
  const view = mounted;
  await view.settled();
  const facts = view.find({ label: 'Run totals' })?.props['items'] as { label: string; value: string }[];
  assert.equal(facts.find(({ label }) => label === 'State')?.value, 'closed');
  assert.ok(line(view, /^01 ?1 fix round, 3 attempts$/));
  assert.equal(text(view, 'bar:01:builder:2:1'), 'F2');
  assert.ok(view.find({ testId: `bar:gate:gate2:${String(at(10))}` }));
  assert.ok(view.find({ testId: `bar:gate:gate2:${String(at(20))}` }));
  done(view);
  await worker.deactivate();
  rmSync(home, { recursive: true, force: true });
});
