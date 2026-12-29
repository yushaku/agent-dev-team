import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { test } from 'node:test';
import { appendTelemetry, readLogs, readMetricPoints, readSpans, type LogRecord, type MetricPoint, type ReadFilter } from '../src/index.ts';
import { freshDb, resource, span } from './fixtures.ts';

test('a span comes back with its events, links, resource and nanosecond times', () => {
  const db = freshDb();
  const written = span({
    parentSpanId: 's0',
    status: { code: 'error', message: 'refused' },
    attributes: { 'team.ticket': '01', 'team.round': 2, 'team.policy_ids': ['a', 'b'] },
    links: [{ traceId: 't0', spanId: 's9' }],
    events: [{ timeNs: 1_800_000_000_100_000_007n, name: 'refusal', attributes: { 'team.refusal': 'no run' } }],
  });
  assert.deepEqual(appendTelemetry(db, { resource, spans: [written] }), { ok: true });
  assert.deepEqual(readSpans(db), [{ ...written, resource }]);
});

test('logs and metric points come back as written, in time order', () => {
  const db = freshDb();
  const logs: LogRecord[] = [
    { timeNs: 20n, severity: 'warn', body: 'second', attributes: {}, traceId: 't1', spanId: 's1' },
    { timeNs: 10n, severity: 'info', body: 'first', attributes: { 'team.feature': 'otel' } },
  ];
  const metrics: MetricPoint[] = (['counter', 'gauge', 'histogram'] as const).map((kind, i) => ({
    name: `team.${kind}`,
    kind,
    timeNs: BigInt(i),
    value: i + 0.5,
    attributes: { 'team.run_id': 'r1' },
  }));
  appendTelemetry(db, { resource, logs, metrics });
  assert.deepEqual(readLogs(db), [
    { ...logs[1], resource },
    { ...logs[0], resource },
  ]);
  assert.deepEqual(
    readMetricPoints(db),
    metrics.map((point) => ({ ...point, resource })),
  );
});

test('reads filter by time range [from, to), trace and team attributes', () => {
  const db = freshDb();
  const make = (id: string, startNs: bigint, feature: string, ticket: string) =>
    span({
      spanId: id,
      traceId: `t-${id}`,
      startNs,
      endNs: startNs,
      attributes: { 'team.feature': feature, 'team.ticket': ticket, 'team.run_id': `r-${feature}`, 'team.project': `/p/${feature}` },
    });
  appendTelemetry(db, { resource, spans: [make('a', 10n, 'x', '01'), make('b', 20n, 'x', '02'), make('c', 30n, 'y', '01')] });
  const ids = (filter: Parameters<typeof readSpans>[1]) => readSpans(db, filter).map((s) => s.spanId);
  assert.deepEqual(ids({ fromNs: 20n }), ['b', 'c']);
  assert.deepEqual(ids({ toNs: 20n }), ['a']);
  assert.deepEqual(ids({ traceId: 't-b' }), ['b']);
  assert.deepEqual(ids({ feature: 'x', ticket: '01' }), ['a']);
  assert.deepEqual(ids({ runId: 'r-y' }), ['c']);
  assert.deepEqual(ids({ project: '/p/x' }), ['a', 'b']);
});

test('the same filters apply to logs and metric points', () => {
  const db = freshDb();
  appendTelemetry(db, {
    resource,
    logs: [{ timeNs: 1n, severity: 'info', body: 'kept', attributes: { 'team.ticket': '01' }, traceId: 't1' }],
    metrics: [{ name: 'n', kind: 'gauge', timeNs: 1n, value: 1, attributes: { 'team.ticket': '01' } }],
  });
  assert.equal(readLogs(db, { ticket: '01', traceId: 't1' }).length, 1);
  assert.equal(readLogs(db, { ticket: '02' }).length, 0);
  assert.equal(readMetricPoints(db, { ticket: '01', fromNs: 1n }).length, 1);
  assert.equal(readMetricPoints(db, { ticket: '02' }).length, 0);
});

test('one filter variable serves all three reads; a trace id does not narrow metric points', () => {
  const db = freshDb();
  const point = (name: string, ticket: string): MetricPoint => ({ name, kind: 'gauge', timeNs: 1n, value: 1, attributes: { 'team.ticket': ticket } });
  appendTelemetry(db, { resource, metrics: [point('mine', '01'), point('other', '02')] });
  const filter: ReadFilter = { ticket: '01', traceId: 'abc' };
  assert.deepEqual([readSpans(db, filter), readLogs(db, filter)], [[], []]);
  assert.deepEqual(
    readMetricPoints(db, filter).map((m) => m.name),
    ['mine'],
  );
});

test('a failed write is returned, not thrown, and leaves nothing of the batch', () => {
  const db = freshDb();
  appendTelemetry(db, { resource, spans: [span()] });
  const result = appendTelemetry(db, { resource, spans: [span({ spanId: 'new' }), span()] });
  assert.ok(!result.ok);
  assert.match(result.error, /UNIQUE/);
  assert.deepEqual(
    readSpans(db).map((s) => s.spanId),
    ['s1'],
  );
});

test('a path that cannot hold a database is returned as an error', () => {
  const db = freshDb();
  mkdirSync(dirname(dirname(db)), { recursive: true });
  writeFileSync(dirname(db), 'a file where the folder should be');
  assert.equal(appendTelemetry(db, { resource, spans: [span()] }).ok, false);
});

test('reading before anything was written finds nothing and creates nothing', () => {
  const db = freshDb();
  assert.deepEqual([readSpans(db), readLogs(db), readMetricPoints(db)], [[], [], []]);
  assert.equal(existsSync(db), false);
});
