// The event store: one SQLite file per repository, in the main checkout's git-excluded .team/,
// so every worktree reaches it and a sandboxed worker can be allowed to write it.
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { type Actor, type EventType, field, type NewEvent, type TeamEvent } from '../domain/events.ts';
import { upcast } from '../domain/upcast.ts';
import type { EventStore } from '../ports/event-store.ts';

// The table is the contract a rewrite keeps; projections, when added, are rebuilt from it.
const schema = `
PRAGMA busy_timeout = 10000;
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS event (
  seq      INTEGER PRIMARY KEY AUTOINCREMENT,
  feature  TEXT NOT NULL,
  run_id   TEXT NOT NULL,
  type     TEXT NOT NULL,
  v        INTEGER NOT NULL,
  actor    TEXT NOT NULL,
  idem_key TEXT UNIQUE,
  data     TEXT NOT NULL,
  trace_id TEXT,
  at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS event_feature ON event (feature, seq);
CREATE TRIGGER IF NOT EXISTS event_no_update BEFORE UPDATE ON event BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
CREATE TRIGGER IF NOT EXISTS event_no_delete BEFORE DELETE ON event BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
`;

export function openSqliteStore(path: string): EventStore {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(schema);
  const select = db.prepare('SELECT * FROM event WHERE feature = ? ORDER BY seq');
  const selectAfter = db.prepare('SELECT * FROM event WHERE seq > ? ORDER BY seq');
  const selectRuns = db.prepare("SELECT * FROM event WHERE type IN ('run.started', 'run.closed') ORDER BY seq");
  const insert = db.prepare(
    `INSERT INTO event (feature, run_id, type, v, actor, idem_key, data, trace_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (idem_key) DO NOTHING RETURNING *`,
  );
  const closedRun = db.prepare("SELECT 1 FROM event WHERE feature = ? AND type = 'run.closed'");
  const byKey = db.prepare('SELECT * FROM event WHERE idem_key = ?');
  /** `existing` when the same step was recorded before. */
  const add = (event: NewEvent): { event: TeamEvent; existing: boolean } => {
    const row = insert.get(
      event.feature,
      event.runId,
      event.type,
      event.v,
      event.actor,
      event.idemKey ?? null,
      JSON.stringify(event.data),
      event.traceId ?? null,
      new Date().toISOString(),
    );
    const found = row ?? (event.idemKey === undefined ? undefined : byKey.get(event.idemKey));
    if (!found) {
      throw new Error('event store: insert returned no row');
    }
    return { event: upcast(toEvent(found)), existing: !row };
  };
  return {
    read: (feature) => select.all(feature).map((row) => upcast(toEvent(row))),
    readAfter: (seq) => selectAfter.all(seq).map((row) => upcast(toEvent(row))),
    runs() {
      const events = selectRuns.all().map((row) => upcast(toEvent(row)));
      const closed = new Set(events.filter(({ type }) => type === 'run.closed').map(({ feature }) => feature));
      return events
        .filter(({ type }) => type === 'run.started')
        .map((event) => ({ feature: event.feature, runId: event.runId, branch: field(event, 'branch'), closed: closed.has(event.feature) }));
    },
    append(events, openFeature) {
      db.exec('BEGIN IMMEDIATE');
      try {
        if (openFeature !== undefined && closedRun.get(openFeature)) {
          db.exec('ROLLBACK');
          return { recorded: [], existing: [], closed: true };
        }
        const added = events.map((event) => add(event));
        db.exec('COMMIT');
        const rows = (existing: boolean) => added.filter((one) => one.existing === existing).map(({ event }) => event);
        return { recorded: rows(false), existing: rows(true) };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => {
      db.close();
    },
  };
}

/** Every event of a store someone else owns, oldest first; opens it read-only, and no store yet holds none. */
export function readSqliteEvents(path: string): TeamEvent[] {
  if (!existsSync(path)) {
    return [];
  }
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 10000');
    return db
      .prepare('SELECT * FROM event ORDER BY seq')
      .all()
      .map((row) => upcast(toEvent(row)));
  } finally {
    db.close();
  }
}

function toEvent(row: Record<string, unknown>): TeamEvent {
  const traceId = row.trace_id;
  return {
    seq: Number(row.seq),
    feature: String(row.feature),
    runId: String(row.run_id),
    type: String(row.type) as EventType,
    v: Number(row.v),
    actor: String(row.actor) as Actor,
    data: JSON.parse(String(row.data)) as Record<string, unknown>,
    at: String(row.at),
    ...(typeof row.idem_key === 'string' ? { idemKey: row.idem_key } : {}),
    ...(typeof traceId === 'string' ? { traceId } : {}),
  };
}
