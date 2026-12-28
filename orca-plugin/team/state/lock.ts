// An exclusive SQLite lock on <dir>/run.lock.db for as long as `fn` runs (the pattern of ledger/lock.ts):
// the OS drops it when the holder dies, so there is no stale lock to clean up.
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Refusal } from '../config/refusal.ts';

const WAIT_MS = 60_000;

export function withLock<T>(dir: string, fn: () => T): T {
  const db = new DatabaseSync(join(dir, 'run.lock.db'));
  try {
    db.exec(`PRAGMA busy_timeout=${String(WAIT_MS)}`);
    try {
      db.exec('BEGIN EXCLUSIVE');
    } catch (error) {
      throw new Refusal(`cannot lock ${dir}/run.json (waited ${String(WAIT_MS / 1000)}s for another team command): ${(error as Error).message}`, {
        cause: error,
      });
    }
    return fn();
  } finally {
    // Closing rolls the transaction back, which releases the lock.
    db.close();
  }
}
