// Exclusive SQLite locks (the pattern of ledger/lock.ts): the OS drops one when its holder dies, so there is
// no stale lock to clean up.
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Refusal } from '../config/refusal.ts';

const WAIT_MS = 60_000;
const SQLITE_BUSY = 5;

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

/** Held by `close` for its whole run and by `gate open`, so no gate appears between close's gate2 check and its end. */
export function deliveryLock(dir: string) {
  const file = join(dir, 'delivery.lock.db');
  try {
    return lock(file, WAIT_MS);
  } catch (error) {
    const { errcode = 0, message } = error as Error & { errcode?: number };
    const why =
      errcode % 256 === SQLITE_BUSY
        ? `a team close or gate open of this Run is still running (waited ${String(WAIT_MS / 1000)}s); run it again when it has ended`
        : `cannot lock ${file}: ${message}; fix the file or its permissions and run it again`;
    throw new Refusal(why, { cause: error });
  }
}
