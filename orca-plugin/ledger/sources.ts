import { required } from './json.ts';
import { env as processEnv } from './config.ts';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { SOURCES, adapters, sourceOf } from './registry.ts';
import type { Store } from './store.ts';

/** Where each source lives under the home directory, from the registry. `AGENT_LEDGER_<KIND>` overrides it (cycle.ts and the dashboard use the same rule). */
export const SOURCE_PATHS: Record<string, string> = Object.fromEntries(SOURCES.map((s) => [s.kind, s.root]));
export const rootOf = (kind: string, env: NodeJS.ProcessEnv = processEnv) =>
  resolve(env['AGENT_LEDGER_' + kind.toUpperCase()] || join(homedir(), required(sourceOf(kind)).root));

/** How each parser counts tokens, one short line for the methodology view (Vietnamese, like the rest of the page). Each source's note comes from the registry. */
export const SOURCE_NOTES: Record<string, string> = {
  ...Object.fromEntries(SOURCES.map((s) => [s.kind, s.note])),
  orca: 'orca orchestration run-list, task-list, gate-list, worker-list, worker-show, inbox --json --full, làm mới ở nền. Orca không chạy thì các tab khác vẫn hoạt động.',
};

/** `files` counts archived log files, and only for sources that are files (a database or Orca's saved CLI answers are not files): null otherwise. `present` says the ledger has archived anything from the source. */
export type SourceInfo = {
  kind: string /** The public id its usage is shown under (the kind for a source that is not an Agent). */;
  id: string /** The Agent's declared series colour, if any. */;
  colour: string | null;
  path: string;
  files: number | null;
  present: boolean;
  note: string;
};

/** The roots this ledger reads, as resolved by the pass that last ran, so the dashboard shows what ingest used. */
export function recordRoots(store: Store, env: NodeJS.ProcessEnv = processEnv) {
  const put = store.db.prepare('INSERT OR REPLACE INTO source_roots(kind,path) VALUES(?,?)');
  for (const { kind } of SOURCES) {
    put.run(kind, rootOf(kind, env));
  }
  put.run('orca', env.AGENT_LEDGER_ORCA || 'orca');
}

/** The sources the ledger reads: kind, resolved path (home shown as ~), archived file count, accounting note. */
export function readSources(db: DatabaseSync): SourceInfo[] {
  const saved = new Map(
    db
      .prepare('SELECT kind,path FROM source_roots')
      .all()
      .map((r) => [String(r.kind), String(r.path)]),
  );
  const count = db.prepare('SELECT count(*) n FROM sources WHERE kind=? AND source_gone_at IS NULL');
  const home = homedir();
  const shown = (path: string) => (path === home || path.startsWith(home + '/') ? '~' + path.slice(home.length) : path);
  return [...SOURCES.map((s) => s.kind), 'orca'].map((kind) => {
    const n = Number(count.get(kind)?.n ?? 0),
      adapter = adapters().find((a) => a.kind === kind);
    return {
      kind,
      id: adapter?.id ?? kind,
      colour: adapter?.colour ?? null,
      path: shown(saved.get(kind) ?? (kind === 'orca' ? processEnv.AGENT_LEDGER_ORCA || 'orca' : rootOf(kind))),
      files: sourceOf(kind) && sourceOf(kind)?.capture.strategy !== 'sqlite-tables' ? n : null,
      present: n > 0,
      note: (kind === 'orca' ? SOURCE_NOTES.orca : sourceOf(kind)?.note) ?? '',
    };
  });
}
