import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** The team facts a read can filter on; each is the span, log or metric attribute of that name. */
export const FILTER_ATTRIBUTES = { project: 'team.project', feature: 'team.feature', runId: 'team.run_id', ticket: 'team.ticket' } as const;

/** Only the logs that are exported `team` events have it. */
export const EVENT_SEQ = 'team.event.seq';

/** A query must spell the expression exactly as the index does, so both take it from here. */
export const attributeSql = (name: string): string => `json_extract(attributes, '$."${name}"')`;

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
  CREATE INDEX spans_time ON spans (start_ns);
  CREATE INDEX spans_trace ON spans (trace_id);
  CREATE INDEX spans_feature ON spans (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX spans_run ON spans (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX spans_ticket ON spans (json_extract(attributes, '$."team.ticket"'));
  CREATE INDEX logs_time ON logs (time_ns);
  CREATE INDEX logs_trace ON logs (trace_id);
  CREATE INDEX logs_feature ON logs (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX logs_run ON logs (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX logs_ticket ON logs (json_extract(attributes, '$."team.ticket"'));
  CREATE INDEX metric_points_time ON metric_points (time_ns);
  CREATE INDEX metric_points_feature ON metric_points (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX metric_points_run ON metric_points (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX metric_points_ticket ON metric_points (json_extract(attributes, '$."team.ticket"'));
  `,
  `
  CREATE UNIQUE INDEX logs_event ON logs (json_extract(attributes, '$."team.project"'), json_extract(attributes, '$."team.event.seq"'))
    WHERE json_extract(attributes, '$."team.event.seq"') IS NOT NULL;
  `,
];

const BUSY_MS = 2000;

/** SQLITE_BUSY or SQLITE_LOCKED, extended codes included. */
const contended = (error: unknown): boolean => [5, 6].includes((error as { errcode: number }).errcode % 256);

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
      if (!contended(error) || Date.now() > giveUp) {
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
