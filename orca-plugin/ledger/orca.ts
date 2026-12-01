import { sequence } from './iteration.ts';
import { required, array, dictionary, fields, object, parse, string } from './json.ts';
import { orcaResult } from './orca-json.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { type Store, hash } from './store.ts';
import { type SQLOutputValue } from 'node:sqlite';
const workerList = 'worker-list';

const execute = promisify(execFile);
const endedDispatch = new Set(['completed', 'failed', 'cancelled', 'canceled', 'abandoned']);
const endedTask = new Set(['completed', 'failed', 'cancelled', 'canceled']);
const endedRun = new Set(['merged', 'cancelled', 'canceled', 'completed', 'failed', 'closed', 'done', 'succeeded']);
const readCache = fields({ paths: array(string), workerHash: string, dispatches: dictionary(string) });
type OrcaResult = NonNullable<ReturnType<typeof orcaResult>>;
type Workers = NonNullable<OrcaResult['workers']>;
type Update = { id: string; entry: string; terminal: boolean; active: boolean; cache: RunCache };
type RunCache = { paths: string[]; workerHash?: string; dispatches: Record<string, string> };

export async function snapshot(store: Store, binary: string, errors: string[]) {
  const now = Date.now();
  const revision = required(store.db.prepare('SELECT revision FROM orca_revision').get()).revision;
  const responses = new Map<string, Buffer>();
  const failed: string[] = [];
  const updates: Update[] = [];
  const initialErrors = errors.length;
  const seen = new Set<string>();
  const listed = new Set<string>();
  const keyOf = (command: string, args: string[]) => JSON.stringify([command, ...args]);
  async function read(command: string, args: string[]) {
    const { stdout } = await execute(binary, ['orchestration', command, ...args, '--json', '--full'], { timeout: 20000, maxBuffer: 64 * 1024 * 1024 });
    const { ok, result: raw } = object(parse(stdout));
    const result = orcaResult(raw);
    if (ok === false || !result) {
      throw Error('Orca request failed: ' + keyOf(command, args));
    }
    return { result, bytes: Buffer.from(JSON.stringify(raw)) };
  }
  async function request(command: string, args: string[], paths: string[], key = keyOf(command, args)) {
    const { result, bytes } = await read(command, args);
    responses.set(key, bytes);
    seen.add(key);
    paths.push(key);
    return result;
  }
  async function pages<K extends 'runs' | 'workers'>(command: string, args: string[], field: K, paths: string[]) {
    const items: NonNullable<OrcaResult[K]>[number][] = [];
    const visited = new Set<string>();
    async function load(cursor?: string): Promise<void> {
      const argsWithCursor = [...args, '--limit', '100', ...(cursor ? ['--cursor', cursor] : [])];
      const key = keyOf(command, [...args, '--page', String(visited.size)]);
      const page = await request(command, argsWithCursor, paths, key);
      items.push(...(page[field] || []));
      const next = page.nextCursor ?? page.page?.nextCursor;
      if (!next) {
        return;
      }
      if (visited.has(next)) {
        throw Error('Orca repeated a pagination cursor');
      }
      visited.add(next);
      return load(next);
    }
    await load();
    return items;
  }
  const runs = await pages('run-list', [], 'runs', []);
  const pending = runs.flatMap((run) => {
    listed.add(run.id);
    const entry = hash(Buffer.from(JSON.stringify(run)));
    const cached = store.db.prepare('SELECT * FROM orca_runs WHERE id=?').get(run.id);
    const saved = cached && readCache(parse(String(cached.paths)));
    const previous: RunCache | undefined =
      saved?.paths && saved.dispatches ? { paths: saved.paths, workerHash: saved.workerHash, dispatches: saved.dispatches } : undefined;
    if (previous && cached?.entry_hash === entry && Number(cached.next_poll_at) > now) {
      for (const path of previous.paths) {
        seen.add(path);
      }
      return [];
    }
    return [{ run, entry, previous, unchanged: cached?.entry_hash === entry }];
  });

  // A global worker inventory lets several live runs share a change check.
  // A CLI bound to one run can return a narrower scope; fall back to scoped reads.
  async function inventory() {
    if (pending.filter((p) => p.unchanged).length < 4) {
      return;
    }
    const groups = new Map<string, Workers>();
    const visited = new Set<string>();
    async function load(cursor?: string): Promise<boolean> {
      const { result: page } = await read(workerList, ['--limit', '100', ...(cursor ? ['--cursor', cursor] : [])]);
      if (page.scope?.source !== 'all' || (page.page?.hasMore && !page.page.nextCursor)) {
        return false;
      }
      for (const w of page.workers || []) {
        const id = w.runId || '';
        const list = groups.get(id) || [];
        list.push(w);
        groups.set(id, list);
      }
      const next = page.page?.nextCursor;
      if (!next) {
        return true;
      }
      if (visited.has(next)) {
        return false;
      }
      visited.add(next);
      return load(next);
    }
    try {
      if (!(await load())) {
        return;
      }
      return groups;
    } catch {
      return;
    }
  }
  const inventoryResult = inventory();
  async function poll({ run, entry, previous, unchanged }: (typeof pending)[number]) {
    const args = ['--run', run.id];
    const paths: string[] = [];
    const dispatches: Record<string, string> = {};
    const { tasks } = await request('task-list', args, paths);
    const { gates } = await request('gate-list', args, paths);
    await request('inbox', [...args, '--limit', '500'], paths);
    const groups = await inventoryResult;
    const summary = groups?.get(run.id) ?? [];
    const digestWorkers = (workers: Workers) => hash(Buffer.from(JSON.stringify(workers)));
    let workers: typeof summary;
    if (groups && unchanged && previous?.workerHash === digestWorkers(summary)) {
      workers = summary;
      for (const key of previous.paths) {
        if (array(string)(parse(key))?.[0] === workerList) {
          seen.add(key);
          paths.push(key);
        }
      }
    } else {
      workers = await pages(workerList, args, 'workers', paths);
    }
    const workerHash = digestWorkers(workers);
    await readDispatches(workers, keyOf, dispatches, unchanged, previous, seen, paths, request);
    // Some CLI versions omit run.status. Open gates, ready/blocked tasks and
    // live dispatches must keep polling even when the list entry is unchanged.
    const active = workers.some((w) => !endedDispatch.has(w.dispatchStatus || ''));
    const terminal =
      !active &&
      (run.status
        ? endedRun.has(run.status)
        : (tasks?.length || 0) > 0 && tasks?.every((t) => endedTask.has(t.status || '')) && gates?.every((g) => g.status === 'resolved'));
    updates.push({ id: run.id, entry, terminal: Boolean(terminal), active, cache: { paths, workerHash, dispatches } });
  }
  await pollPending(pending, poll, failed, errors);
  commitSnapshot(store, revision, responses, updates, now, failed, errors, initialErrors, listed, seen);
}

async function pollPending(
  pending: {
    run: { status?: string | undefined; objective?: string | undefined; created_at?: string | undefined; coordinator_handle?: string | undefined } & {
      id: string;
    };
    entry: string;
    previous: RunCache | undefined;
    unchanged: boolean;
  }[],
  poll: ({
    run,
    entry,
    previous,
    unchanged,
  }: {
    run: { status?: string | undefined; objective?: string | undefined; created_at?: string | undefined; coordinator_handle?: string | undefined } & {
      id: string;
    };
    entry: string;
    previous: RunCache | undefined;
    unchanged: boolean;
  }) => Promise<void>,
  failed: string[],
  errors: string[],
) {
  const queue = pending.values();
  await Promise.all(
    Array.from({ length: Math.min(8, pending.length) }, async () => {
      for await (const job of sequence(queue)) {
        try {
          await poll(job);
        } catch (error) {
          failed.push(job.run.id);
          errors.push('Orca run ' + job.run.id + ': ' + String(error).split('\n')[0]);
        }
      }
    }),
  );
}

async function readDispatches(
  workers: {
    dispatchId?: string | undefined;
    taskId?: string | undefined;
    agentTerminalHandle?: string | undefined;
    runId?: string | undefined;
    dispatchStatus?: string | undefined;
    worktreeId?: string | undefined;
    startOptions?:
      { launch?: { effective?: { agent?: string | undefined; model?: string | undefined; effort?: string | undefined } | undefined } | undefined } | undefined;
  }[],
  keyOf: (command: string, args: string[]) => string,
  dispatches: Record<string, string>,
  unchanged: boolean,
  previous: RunCache | undefined,
  seen: Set<string>,
  paths: string[],
  request: OrcaRequest,
) {
  for await (const w of sequence(workers)) {
    if (!w.dispatchId) {
      continue;
    }
    const key = keyOf('worker-show', ['--dispatch', w.dispatchId]);
    const digest = hash(Buffer.from(JSON.stringify(w)));
    if (endedDispatch.has(w.dispatchStatus || '')) {
      dispatches[w.dispatchId] = digest;
    }
    if (unchanged && previous?.dispatches[w.dispatchId] === digest && dispatches[w.dispatchId]) {
      seen.add(key);
      paths.push(key);
    } else {
      await request('worker-show', ['--dispatch', w.dispatchId], paths);
    }
  }
}

function commitSnapshot(
  store: Store,
  revision: SQLOutputValue,
  responses: Map<string, Buffer>,
  updates: Update[],
  now: number,
  failed: string[],
  errors: string[],
  initialErrors: number,
  listed: Set<string>,
  seen: Set<string>,
) {
  store.db.exec('BEGIN IMMEDIATE');
  try {
    // A competing daemon or --once may have committed a newer snapshot while
    // the CLI was running. Never move its schedule or observations backwards.
    if (store.db.prepare('UPDATE orca_revision SET revision=revision+1 WHERE revision=?').run(revision).changes) {
      const changed = new Set<string>();
      for (const [key, bytes] of responses) {
        const id = store.source('orca', key);
        if (store.record(id, 1, 'result', bytes)) {
          changed.add(key);
        }
        store.db.prepare('UPDATE sources SET source_gone_at=NULL WHERE id=? AND source_gone_at IS NOT NULL').run(id);
      }
      savePollSchedules(updates, store, changed, now);
      for (const id of failed) {
        store.db.prepare('DELETE FROM orca_runs WHERE id=?').run(id);
      }
      if (errors.length === initialErrors) {
        for (const row of store.db.prepare('SELECT id FROM orca_runs').all()) {
          if (!listed.has(String(row.id))) {
            store.db.prepare('DELETE FROM orca_runs WHERE id=?').run(row.id);
          }
        }
        for (const row of store.db.prepare("SELECT id,path FROM sources WHERE kind='orca' AND source_gone_at IS NULL").all()) {
          if (!seen.has(String(row.path))) {
            store.db.prepare('UPDATE sources SET source_gone_at=CURRENT_TIMESTAMP WHERE id=?').run(row.id);
          }
        }
      }
    }
    store.db.exec('COMMIT');
  } catch (error) {
    store.db.exec('ROLLBACK');
    throw error;
  }
}

function savePollSchedules(updates: Update[], store: Store, changed: Set<string>, now: number) {
  for (const { id, entry, terminal, active, cache } of updates) {
    const old = store.db.prepare('SELECT * FROM orca_runs WHERE id=?').get(id);
    const stable =
      old?.entry_hash === entry && old.terminal === Number(terminal) && old.paths === JSON.stringify(cache) && !cache.paths.some((path) => changed.has(path));
    const since = stable && old.settled_since !== null ? Number(old.settled_since) : now;
    const minute = 60000;
    let next = now + minute;
    if (!active) {
      const checkpoints = terminal ? [10, 60, 360] : [5, 20];
      const upcoming = checkpoints.map((m) => since + m * minute).find((at) => at > now);
      next = upcoming ?? now + (terminal ? 1440 : 60) * minute;
    }
    store.db
      .prepare(
        `INSERT OR REPLACE INTO orca_runs
          (id,entry_hash,terminal,paths,last_polled_at,settled_since,next_poll_at) VALUES(?,?,?,?,?,?,?)`,
      )
      .run(id, entry, Number(terminal), JSON.stringify(cache), now, since, next);
  }
}

type OrcaRequest = (command: string, args: string[], paths: string[], key?: string) => Promise<OrcaResult>;
