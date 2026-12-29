import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** The team facts a read can filter on; each is the span, log or metric attribute of that name. */
export const FILTER_ATTRIBUTES = { project: 'team.project', feature: 'team.feature', runId: 'team.run_id', ticket: 'team.ticket' } as const;

/** A query must spell the expression exactly as the index does, so both take it from here. */
export const attributeSql = (name: string): string => `json_extract(attributes, '$."${name}"')`;

const indexes = (table: string, time: string): string =>
  [
    ['time', time],
    ['trace', 'trace_id'],
    ['feature', attributeSql(FILTER_ATTRIBUTES.feature)],
    ['run', attributeSql(FILTER_ATTRIBUTES.runId)],
    ['ticket', attributeSql(FILTER_ATTRIBUTES.ticket)],
  ]
    // Metric points belong to no trace.
    .filter(([key]) => !(table === 'metric_points' && key === 'trace'))
    .map(([key, column]) => `CREATE INDEX ${table}_${key} ON ${table} (${column});`)
    .join('\n');

/**
 * Migration n takes the database from `user_version` n to n + 1. A released one never changes: append the next.
 * Readers and writers of an older release refuse a newer database.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE resources (id INTEGER PRIMARY KEY, attributes TEXT NOT NULL UNIQUE);
  CREATE TABLE spans (
    trace_id TEXT NOT NULL, span_id TEXT NOT NULL, parent_span_id TEXT, resource_id INTEGER NOT NULL REFERENCES resources,
    name TEXT NOT NULL, kind TEXT NOT NULL, start_ns INTEGER NOT NULL, end_ns INTEGER NOT NULL,
    status TEXT NOT NULL, status_message TEXT, attributes TEXT NOT NULL, links TEXT NOT NULL,
    PRIMARY KEY (trace_id, span_id)
  );
  CREATE TABLE span_events (
    trace_id TEXT NOT NULL, span_id TEXT NOT NULL, time_ns INTEGER NOT NULL, name TEXT NOT NULL, attributes TEXT NOT NULL,
    FOREIGN KEY (trace_id, span_id) REFERENCES spans
  );
  CREATE INDEX span_events_span ON span_events (trace_id, span_id);
  CREATE TABLE logs (
    time_ns INTEGER NOT NULL, severity TEXT NOT NULL, body TEXT NOT NULL, attributes TEXT NOT NULL,
    trace_id TEXT, span_id TEXT, resource_id INTEGER NOT NULL REFERENCES resources
  );
  CREATE TABLE metric_points (
    name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('counter', 'gauge', 'histogram')), time_ns INTEGER NOT NULL,
    value REAL NOT NULL, attributes TEXT NOT NULL, resource_id INTEGER NOT NULL REFERENCES resources
  );
  ${indexes('spans', 'start_ns')}
  ${indexes('logs', 'time_ns')}
  ${indexes('metric_points', 'time_ns')}
  `,
];

const BUSY_MS = 2000;

const userVersion = (db: DatabaseSync): number => Number(db.prepare('PRAGMA user_version').get()?.['user_version']);

export function migrate(db: DatabaseSync, migrations: readonly string[] = MIGRATIONS): void {
  const known = (version: number): number => {
    if (version > migrations.length) {
      throw new Error(`telemetry database is version ${String(version)}, newer than this release's ${String(migrations.length)}; update it`);
    }
    return version;
  };
  if (known(userVersion(db)) === migrations.length) {
    return;
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    // Read again under the lock: another process may have upgraded it meanwhile.
    for (const migration of migrations.slice(known(userVersion(db)))) {
      db.exec(migration);
    }
    db.exec(`PRAGMA user_version = ${String(migrations.length)}; COMMIT`);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** SQLite answers "locked" at once, without the busy timeout, while another process turns WAL on. */
function useWal(db: DatabaseSync): void {
  const giveUp = Date.now() + BUSY_MS;
  for (;;) {
    try {
      db.exec('PRAGMA journal_mode = WAL');
      return;
    } catch (error) {
      if (Date.now() > giveUp) {
        throw error;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
}

/** Opens the database, creating or upgrading it. The caller closes it. */
export function openDatabase(path: string): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA busy_timeout = ${String(BUSY_MS)}`);
    // Refuses a newer database before anything changes it.
    if (userVersion(db) <= MIGRATIONS.length) {
      useWal(db);
    }
    migrate(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
