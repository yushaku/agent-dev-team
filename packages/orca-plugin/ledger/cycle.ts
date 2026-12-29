import { env as processEnv } from './config.ts';
import { sep } from 'node:path';
import type { Store } from './store.ts';
import { files, ingestFile, missing } from './files.ts';
import { snapshot } from './orca.ts';
import { inventoryOf } from './agents.ts';
import { SOURCES } from './registry.ts';
import { recordRoots, rootOf } from './sources.ts';

export async function cycle(store: Store, env = processEnv, timings?: Record<string, number>) {
  const errors: string[] = [];
  try {
    recordRoots(store, env);
  } catch {
    /* Root discovery is optional; continue capturing sources. */
  }
  for (const { kind, capture } of SOURCES) {
    const started = performance.now();
    const root = rootOf(kind, env);
    const seen = new Set<string>();
    const unreadable: string[] = [];
    try {
      store.db.exec('BEGIN IMMEDIATE');
      for (const path of capture.strategy === 'sqlite-tables'
        ? [root]
        : files(root, kind, (dir, error) => {
            unreadable.push(dir + sep);
            errors.push(dir + ': ' + String(error));
          })) {
        store.db.exec('SAVEPOINT file');
        try {
          ingestFile(store, kind, path);
          seen.add(path);
        } catch (error) {
          store.db.exec('ROLLBACK TO file');
          if (!missing(error)) {
            seen.add(path);
            errors.push(path + ': ' + String(error));
          }
        }
        store.db.exec('RELEASE file');
      }
      markMissingSources(store, kind, seen, unreadable);
      store.db.exec('COMMIT');
    } catch (error) {
      if (store.db.isTransaction) {
        store.db.exec('ROLLBACK');
      }
      errors.push(kind + ': ' + String(error));
    }
    if (timings) {
      timings[kind] = Math.round(performance.now() - started);
    }
  }
  const started = performance.now();
  try {
    await snapshot(store, env.AGENT_LEDGER_ORCA || 'orca', errors);
  } catch (error) {
    errors.push('orca: ' + String(error));
  }
  if (timings) {
    timings.orca = Math.round(performance.now() - started);
  }
  // Optional labels: started beside the pass, no database access and never awaited (a hung Orca or a busy ledger must not hold ingest).
  inventoryOf(store).refresh(env.AGENT_LEDGER_ORCA || 'orca');
  return errors;
}

function markMissingSources(store: Store, kind: string, seen: Set<string>, unreadable: string[]) {
  for (const row of store.db.prepare('SELECT id,path FROM sources WHERE kind=? AND source_gone_at IS NULL').all(kind)) {
    if (!seen.has(String(row.path)) && !unreadable.some((dir) => String(row.path).startsWith(dir))) {
      store.db.prepare('UPDATE sources SET source_gone_at=CURRENT_TIMESTAMP WHERE id=?').run(row.id);
    }
  }
}
