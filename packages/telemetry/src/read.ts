import { existsSync } from 'node:fs';
import type { DatabaseSync, SQLInputValue, SQLOutputValue } from 'node:sqlite';
import type { Attributes, LogRecord, MetricPoint, Span, SpanEvent, SpanLink } from './model.ts';
import { attributeSql, EVENT_SEQ, FILTER_ATTRIBUTES, openDatabase } from './schema.ts';

/** `fromNs` is included, `toNs` is not; a span is placed by its start. */
export interface ReadFilter {
  fromNs?: bigint;
  toNs?: bigint;
  traceId?: string;
  project?: string;
  feature?: string;
  runId?: string;
  ticket?: string;
}

type Stored<T> = T & { resource: Attributes };
type Row = Record<string, SQLOutputValue>;

const text = (value: SQLOutputValue | undefined): string => String(value);
const json = (value: SQLOutputValue | undefined): unknown => JSON.parse(text(value));
const attributes = (row: Row): Attributes => json(row['attributes']) as Attributes;

function select(db: DatabaseSync, sql: string, values: SQLInputValue[]): Row[] {
  const statement = db.prepare(sql);
  // Nanoseconds do not fit a JavaScript number.
  statement.setReadBigInts(true);
  return statement.all(...values);
}

function rows(db: DatabaseSync, table: string, time: string, filter: ReadFilter, eventsOnly = false): Row[] {
  // `resources` has an `attributes` column too.
  const sqlOf = (name: string): string => attributeSql(name).replace('attributes', 't.attributes');
  const conditions: [string, SQLInputValue | undefined][] = [
    [`t.${time} >= ?`, filter.fromNs],
    [`t.${time} < ?`, filter.toNs],
    // A caller's shared ReadFilter may carry a trace id; metric_points has no such column.
    ['t.trace_id = ?', table === 'metric_points' ? undefined : filter.traceId],
    ...Object.entries(FILTER_ATTRIBUTES).map(([key, name]): [string, string | undefined] => [
      `${sqlOf(name)} = ?`,
      filter[key as keyof typeof FILTER_ATTRIBUTES],
    ]),
  ];
  const used = conditions.filter((condition): condition is [string, SQLInputValue] => condition[1] !== undefined);
  const all = [...used.map(([sql]) => sql), ...(eventsOnly ? [`${sqlOf(EVENT_SEQ)} IS NOT NULL`] : [])];
  const where = all.length ? `WHERE ${all.join(' AND ')}` : '';
  return select(
    db,
    `SELECT t.*, r.attributes AS resource FROM ${table} t JOIN resources r ON r.id = t.resource_id ${where} ORDER BY t.${time}, t.rowid`,
    used.map(([, value]) => value),
  );
}

/** Nothing was written yet: nothing to read, and a read creates no database. */
function read<T>(path: string, query: (db: DatabaseSync) => T[]): T[] {
  if (!existsSync(path)) {
    return [];
  }
  const db = openDatabase(path);
  try {
    return query(db);
  } finally {
    db.close();
  }
}

const traceOf = (row: Row): { traceId?: string; spanId?: string } => ({
  ...(row['trace_id'] === null ? {} : { traceId: text(row['trace_id']) }),
  ...(row['span_id'] === null ? {} : { spanId: text(row['span_id']) }),
});

const spanEvents = (db: DatabaseSync, row: Row): SpanEvent[] =>
  select(db, 'SELECT * FROM span_events WHERE trace_id = ? AND span_id = ? ORDER BY time_ns, rowid', [text(row['trace_id']), text(row['span_id'])]).map(
    (event) => ({
      timeNs: event['time_ns'] as bigint,
      name: text(event['name']),
      attributes: attributes(event),
    }),
  );

export const readSpans = (path: string, filter: ReadFilter = {}): Stored<Span>[] =>
  read(path, (db) =>
    rows(db, 'spans', 'start_ns', filter).map((row) => ({
      traceId: text(row['trace_id']),
      spanId: text(row['span_id']),
      ...(row['parent_span_id'] === null ? {} : { parentSpanId: text(row['parent_span_id']) }),
      name: text(row['name']),
      kind: text(row['kind']) as Span['kind'],
      startNs: row['start_ns'] as bigint,
      endNs: row['end_ns'] as bigint,
      status: {
        code: text(row['status']) as Span['status']['code'],
        ...(row['status_message'] === null ? {} : { message: text(row['status_message']) }),
      },
      attributes: attributes(row),
      links: json(row['links']) as SpanLink[],
      events: spanEvents(db, row),
      resource: json(row['resource']) as Attributes,
    })),
  );

const logs = (path: string, filter: ReadFilter, eventsOnly: boolean): Stored<LogRecord>[] =>
  read(path, (db) =>
    rows(db, 'logs', 'time_ns', filter, eventsOnly).map((row) => ({
      timeNs: row['time_ns'] as bigint,
      severity: text(row['severity']) as LogRecord['severity'],
      body: text(row['body']),
      attributes: attributes(row),
      ...traceOf(row),
      resource: json(row['resource']) as Attributes,
    })),
  );

export const readLogs = (path: string, filter: ReadFilter = {}): Stored<LogRecord>[] => logs(path, filter, false);

/** The records that carry an exported event. */
export const readEventLogs = (path: string, filter: ReadFilter): Stored<LogRecord>[] => logs(path, filter, true);

/** Metric points belong to no trace, so `traceId` is not one of their filters. */
export const readMetricPoints = (path: string, filter: Omit<ReadFilter, 'traceId'> = {}): Stored<MetricPoint>[] =>
  read(path, (db) =>
    rows(db, 'metric_points', 'time_ns', filter).map((row) => ({
      name: text(row['name']),
      kind: text(row['kind']) as MetricPoint['kind'],
      timeNs: row['time_ns'] as bigint,
      value: Number(row['value']),
      attributes: attributes(row),
      resource: json(row['resource']) as Attributes,
    })),
  );
