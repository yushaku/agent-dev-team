// The event store: one SQLite file per repository, inside the shared .git directory,
// so every worktree reaches it and git never tracks it.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Actor, EventType, NewEvent, TeamEvent } from '../domain/events.ts';
import { upcast } from '../domain/upcast.ts';
import type { EventStore, EventTx } from '../ports/event-store.ts';

// The table is the contract a rewrite keeps; projections, when added, are rebuilt from it.
const schema = `
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 10000;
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
  const insert = db.prepare(
    `INSERT INTO event (feature, run_id, type, v, actor, idem_key, data, trace_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (idem_key) DO NOTHING RETURNING *`,
  );
  const byKey = db.prepare('SELECT * FROM event WHERE idem_key = ?');
  const tx: EventTx = {
    read: (feature) => select.all(feature).map((row) => upcast(toEvent(row))),
    append: (events) =>
      events.map((event: NewEvent) => {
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
        // No row: the same step was recorded before; return that row.
        const existing = row ?? (event.idemKey === undefined ? undefined : byKey.get(event.idemKey));
        if (!existing) {
          throw new Error('event store: insert returned no row');
        }
        return upcast(toEvent(existing));
      }),
  };
  return {
    async transaction(work) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await work(tx);
        db.exec('COMMIT');
        return result;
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
