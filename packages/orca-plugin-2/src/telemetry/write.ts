import type { DatabaseSync } from 'node:sqlite';
import type { Attributes, Batch, Span } from './model.ts';
import { openDatabase } from './schema.ts';

export type WriteResult = { ok: true } | { ok: false; error: string };

/** Keys in one order, so the same resource is one row. */
const stable = (attributes: Attributes): string => JSON.stringify(Object.fromEntries(Object.entries(attributes).sort(([a], [b]) => a.localeCompare(b))));

function resourceId(db: DatabaseSync, resource: Attributes): number {
  const attributes = stable(resource);
  db.prepare('INSERT OR IGNORE INTO resources (attributes) VALUES (?)').run(attributes);
  return Number(db.prepare('SELECT id FROM resources WHERE attributes = ?').get(attributes)?.['id']);
}

function insertSpans(db: DatabaseSync, resource: number, spans: Span[]): void {
  const insert = db.prepare(
    `INSERT INTO spans (trace_id, span_id, parent_span_id, resource_id, name, kind, start_ns, end_ns, status, status_message, attributes, links)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertEvent = db.prepare('INSERT INTO span_events (trace_id, span_id, time_ns, name, attributes) VALUES (?, ?, ?, ?, ?)');
  for (const span of spans) {
    insert.run(
      span.traceId,
      span.spanId,
      span.parentSpanId ?? null,
      resource,
      span.name,
      span.kind,
      span.startNs,
      span.endNs,
      span.status.code,
      span.status.message ?? null,
      JSON.stringify(span.attributes),
      JSON.stringify(span.links),
    );
    for (const event of span.events) {
      insertEvent.run(span.traceId, span.spanId, event.timeNs, event.name, JSON.stringify(event.attributes));
    }
  }
}

function insertAll(db: DatabaseSync, batch: Batch): void {
  const resource = resourceId(db, batch.resource);
  insertSpans(db, resource, batch.spans ?? []);
  const log = db.prepare('INSERT INTO logs (time_ns, severity, body, attributes, trace_id, span_id, resource_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const record of batch.logs ?? []) {
    log.run(record.timeNs, record.severity, record.body, JSON.stringify(record.attributes), record.traceId ?? null, record.spanId ?? null, resource);
  }
  const metric = db.prepare('INSERT INTO metric_points (name, kind, time_ns, value, attributes, resource_id) VALUES (?, ?, ?, ?, ?, ?)');
  for (const point of batch.metrics ?? []) {
    metric.run(point.name, point.kind, point.timeNs, point.value, JSON.stringify(point.attributes), resource);
  }
}

/** Appends the whole batch or none of it. Fail-open: any error is returned, never thrown. */
export function appendTelemetry(path: string, batch: Batch): WriteResult {
  try {
    const db = openDatabase(path);
    try {
      db.exec('BEGIN IMMEDIATE');
      insertAll(db, batch);
      db.exec('COMMIT');
    } finally {
      // Closing rolls an unfinished transaction back.
      db.close();
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
