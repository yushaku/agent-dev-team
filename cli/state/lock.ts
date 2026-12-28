// Exclusive SQLite locks (the pattern of ledger/lock.ts): the OS drops one when its holder dies, so there is
// no stale lock to clean up.
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Refusal } from '../config/refusal.ts';

const WAIT_MS = 60_000;

/** Locks `file`, waiting up to `ms` for another holder; closing the returned handle releases it. */
export function lock(file: string, ms: number) {
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=${String(ms)}`);
    db.exec('BEGIN EXCLUSIVE');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** Holds <dir>/run.lock.db for as long as `fn` runs. */
export function withLock<T>(dir: string, fn: () => T): T {
  let db: DatabaseSync;
  try {
    db = lock(join(dir, 'run.lock.db'), WAIT_MS);
  } catch (error) {
    throw new Refusal(`cannot lock ${dir}/run.json (waited ${String(WAIT_MS / 1000)}s for another team command): ${(error as Error).message}`, {
      cause: error,
    });
  }
  try {
    return fn();
  } finally {
    // Closing rolls the transaction back, which releases the lock.
    db.close();
  }
}
