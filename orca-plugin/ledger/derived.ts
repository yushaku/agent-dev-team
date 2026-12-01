import type { SQLInputValue, SQLOutputValue } from 'node:sqlite';
import type { Store } from './store.ts';
import { SOURCES, adapterOf, parseFile, sourceOf } from './registry.ts';
import { mergeLines } from './replay.ts';

export const PARSER_VERSION = 14;

export function projectionStatus({ db }: Store) {
  const row = db
    .prepare(
      `SELECT (SELECT count(*) FROM dashboard_errors WHERE version=?) AS errors,
    coalesce((SELECT max(id) FROM ingest_log),0) -
    coalesce((SELECT last_id FROM dashboard_cursor WHERE version=?),0) AS lag`,
    )
    .get(PARSER_VERSION, PARSER_VERSION)!;
  return { errors: Number(row.errors), lag: Number(row.lag) };
}

export function projections({ db }: Store, version = PARSER_VERSION) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dashboard_git(repo TEXT,head TEXT,version INTEGER,value TEXT,PRIMARY KEY(repo,head,version));
    CREATE TABLE IF NOT EXISTS dashboard_cursor(version INTEGER PRIMARY KEY, last_id INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS dashboard_jobs(version INTEGER,source INTEGER,generation INTEGER,first_id INTEGER,target INTEGER,
      PRIMARY KEY(version,source,generation));
    CREATE INDEX IF NOT EXISTS dashboard_job_order ON dashboard_jobs(version,first_id);
    CREATE TABLE IF NOT EXISTS dashboard_errors(version INTEGER,source INTEGER,generation INTEGER,error TEXT,at TEXT,
      PRIMARY KEY(version,source,generation));
    CREATE TABLE IF NOT EXISTS dashboard_files(version INTEGER,source INTEGER,generation INTEGER,sid TEXT,end_id INTEGER,
      PRIMARY KEY(version,source,generation));
    CREATE TABLE IF NOT EXISTS dashboard_sessions(version INTEGER,source INTEGER,generation INTEGER,sid TEXT,data TEXT,
      PRIMARY KEY(version,source,generation,sid));
    CREATE INDEX IF NOT EXISTS dashboard_session_identity ON dashboard_sessions(version,source,sid);
    CREATE TABLE IF NOT EXISTS dashboard_rows(version INTEGER,source INTEGER,generation INTEGER,item TEXT,sid TEXT,hash TEXT,
      PRIMARY KEY(version,source,generation,item));
    CREATE INDEX IF NOT EXISTS dashboard_rows_logical ON dashboard_rows(version,source,sid,item,generation);
    CREATE TABLE IF NOT EXISTS dashboard_commands(version INTEGER,source INTEGER,generation INTEGER,item TEXT,
      timestamp TEXT,rtk_cmd TEXT,project_path TEXT,input_tokens INTEGER,output_tokens INTEGER,saved_tokens INTEGER,exec_time_ms INTEGER,
      PRIMARY KEY(version,source,generation,item));
    CREATE INDEX IF NOT EXISTS dashboard_command_identity ON dashboard_commands(version,source,item,timestamp);
    CREATE TABLE IF NOT EXISTS dashboard_orca(version INTEGER,source INTEGER,generation INTEGER,path TEXT,data TEXT,
      PRIMARY KEY(version,source,generation));
    CREATE TABLE IF NOT EXISTS dashboard_replay(version INTEGER,source INTEGER,generation INTEGER,PRIMARY KEY(version,source,generation));
    CREATE TABLE IF NOT EXISTS dashboard_registry(version INTEGER PRIMARY KEY,kinds TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS dashboard_ingest_source ON ingest_log(source,generation,id);`);
  const cursor = db.prepare('SELECT last_id FROM dashboard_cursor WHERE version=?');
  const latest = db.prepare('SELECT coalesce(max(id),0) AS id FROM ingest_log');
  const next = db.prepare(`SELECT j.*,s.kind,s.path FROM dashboard_jobs j JOIN sources s ON s.id=j.source
    WHERE version=? ORDER BY first_id LIMIT 1`);
  const parts = db.prepare(`SELECT bytes FROM versions JOIN archive.blobs USING(hash)
    WHERE source=? AND generation=? ORDER BY cast(item AS INTEGER)`);
  // A failed rewrite may have changed versions in an older generation. For merged generations
  // use precisely the archive snapshot that last parsed successfully.
  const historicParts = db.prepare(`SELECT b.bytes FROM (
    SELECT item,hash,max(id) FROM ingest_log WHERE source=? AND generation=? AND id<=? GROUP BY item
    ) r JOIN archive.blobs b USING(hash) ORDER BY cast(r.item AS INTEGER)`);
  const rows = db.prepare(`SELECT item,hash,bytes FROM versions JOIN archive.blobs USING(hash)
    WHERE source=? AND generation=? AND item IN (SELECT item FROM ingest_log WHERE id>? AND source=? AND generation=?)`);
  const save = db.prepare('INSERT OR REPLACE INTO dashboard_sessions VALUES(?,?,?,?,?)');
  const removeSession = db.prepare('DELETE FROM dashboard_sessions WHERE version=? AND source=? AND sid=?');
  const command = db.prepare('INSERT OR REPLACE INTO dashboard_commands VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  const removeRestoredCommand = db.prepare(`DELETE FROM dashboard_commands
    WHERE version=? AND source=? AND generation<>? AND item=? AND timestamp IS ? AND rtk_cmd IS ? AND project_path IS ?`);
  const message = db.prepare('INSERT OR REPLACE INTO dashboard_rows VALUES(?,?,?,?,?,?)');
  const sessionRows = db.prepare(`SELECT item,bytes FROM dashboard_rows JOIN archive.blobs USING(hash)
    WHERE version=? AND source=? AND sid=? ORDER BY generation,item`);
  const priorSession = db.prepare('SELECT sid FROM dashboard_rows WHERE version=? AND source=? AND generation=? AND item=?');
  function file(source: SQLInputValue, generation: SQLInputValue, endId?: number) {
    const chunks = endId === undefined ? parts.all(source, generation) : historicParts.all(source, generation, endId);
    return Buffer.concat(chunks.map((r) => Buffer.from(r.bytes as Uint8Array))).toString();
  }
  function parse(kind: string, path: string, source: SQLInputValue, generation: SQLInputValue) {
    const start = performance.now();
    const bytes = file(source, generation);
    let replayBytes = Buffer.byteLength(bytes);
    try {
      let s = parseFile(kind, path, bytes);
      let sid = s.id;
      if (adapterOf(kind)?.inherits?.(s, path, bytes)) {
        sid = String(
          db
            .prepare('SELECT sid FROM dashboard_files WHERE version=? AND source=? AND generation<? ORDER BY generation DESC LIMIT 1')
            .get(version, source, generation)?.sid ?? sid,
        );
      }
      const previous = db.prepare('SELECT sid FROM dashboard_files WHERE version=? AND source=? AND generation=?').get(version, source, generation);
      const end = Number(db.prepare('SELECT max(id) AS id FROM ingest_log WHERE source=? AND generation=?').get(source, generation)!.id);
      db.prepare('INSERT OR REPLACE INTO dashboard_files VALUES(?,?,?,?,?)').run(version, source, generation, sid, end);
      const history = db
        .prepare('SELECT generation,end_id FROM dashboard_files WHERE version=? AND source=? AND sid=? ORDER BY generation')
        .all(version, source, sid);
      if (history.length > 1) {
        let merged = '';
        for (const old of history) {
          const text = old.generation === generation ? bytes : file(source, old.generation, Number(old.end_id));
          if (old.generation !== generation) replayBytes += Buffer.byteLength(text);
          merged = merged ? (adapterOf(kind)?.merge ?? mergeLines)(merged, text) : text;
        }
        s = parseFile(kind, path, merged);
      }
      if (previous && previous.sid !== sid) removeSession.run(version, source, previous.sid);
      removeSession.run(version, source, sid);
      save.run(version, source, history.at(-1)!.generation, sid, JSON.stringify(s));
    } finally {
      console.info(`dashboard replay source=${source} generation=${generation} bytes=${replayBytes} ms=${Math.round(performance.now() - start)}`);
    }
  }
  function project(job: Record<string, SQLOutputValue>, last: number) {
    const { source, generation } = job;
    // sources.kind and sources.path are TEXT NOT NULL.
    const kind = job.kind as string,
      path = job.path as string;
    // Sources this version no longer reads (a removed Agent's session, say) stay archived but are not projected.
    if (kind !== 'orca' && !sourceOf(kind)) return;
    const src = sourceOf(kind);
    if (src?.capture.strategy === 'sqlite-tables') {
      const rowsOf = adapterOf(kind)?.rows;
      const dirty = new Set<string>();
      for (const { item, hash, bytes } of rows.iterate(source, generation, last, source, generation)) {
        const table = String(item).split('/')[0];
        const head = rowsOf?.head.includes(table);
        if (!src.commands && !head && !rowsOf?.children.includes(table)) continue;
        if (src.commands && table !== src.commands) continue;
        const r = JSON.parse(Buffer.from(bytes as Uint8Array).toString());
        if (src.commands) {
          removeRestoredCommand.run(version, source, generation, item, r.timestamp ?? null, r.rtk_cmd ?? null, r.project_path ?? null);
          command.run(
            version,
            source,
            generation,
            item,
            ...['timestamp', 'rtk_cmd', 'project_path', 'input_tokens', 'output_tokens', 'saved_tokens', 'exec_time_ms'].map((k) => r[k] ?? null),
          );
        } else {
          const sid = head ? r.id : r.session_id;
          if (sid == null) continue;
          const old = priorSession.get(version, source, generation, item);
          if (old) dirty.add(String(old.sid));
          message.run(version, source, generation, item, sid, hash);
          dirty.add(String(sid));
        }
      }
      if (rowsOf)
        for (const sid of dirty) {
          const current = [];
          for (const row of sessionRows.iterate(version, source, sid))
            current.push({ table: String(row.item).split('/')[0], item: String(row.item), row: JSON.parse(Buffer.from(row.bytes as Uint8Array).toString()) });
          removeSession.run(version, source, sid);
          const session = rowsOf.parse(current);
          if (session) save.run(version, source, generation, sid, JSON.stringify(session));
        }
    } else if (kind === 'orca')
      db.prepare('INSERT OR REPLACE INTO dashboard_orca VALUES(?,?,?,?,?)').run(version, source, generation, path, file(source, generation));
    else parse(kind, path, source, generation);
  }
  let pruned = false;
  function prune() {
    for (const name of ['sessions', 'commands', 'orca', 'rows', 'files', 'errors', 'jobs', 'cursor', 'registry', 'replay'])
      db.prepare(`DELETE FROM dashboard_${name} WHERE version<?`).run(version - 1);
    // The row cache a previous version kept under its former name stays while that version's cursor does.
    try {
      db.prepare('DELETE FROM dashboard_hermes WHERE version<?').run(version - 1);
    } catch {}
  }
  /**
   * The registry decides what is projected. When the set of registered Source Kinds differs from the one this version last
   * projected, the sources of a removed kind lose their derived rows (the archive stays) and the sources of an added kind are
   * projected again from the archive.
   */
  function reconcile() {
    const kinds = ['orca', ...SOURCES.map((s) => s.kind)].sort();
    const stored = db.prepare('SELECT kinds FROM dashboard_registry WHERE version=?').get(version);
    if (stored?.kinds === JSON.stringify(kinds)) return;
    if (stored) {
      const before: string[] = JSON.parse(String(stored.kinds));
      for (const kind of before.filter((k) => !kinds.includes(k))) {
        const ids = '(SELECT id FROM sources WHERE kind=?)';
        for (const table of ['sessions', 'commands', 'orca', 'rows', 'files', 'errors', 'jobs', 'replay'])
          db.prepare(`DELETE FROM dashboard_${table} WHERE version=? AND source IN ${ids}`).run(version, kind);
      }
      // The sources of an added kind are projected again from the archive by the ordinary bounded jobs, one generation per step.
      const added = kinds.filter((k) => !before.includes(k));
      const generations = db
        .prepare(
          `SELECT s.id AS source,l.generation FROM sources s JOIN (SELECT DISTINCT source,generation FROM ingest_log) l ON l.source=s.id
          WHERE s.kind IN (${added.map(() => '?').join(',')}) ORDER BY s.id,l.generation`,
        )
        .all(...added);
      const target = Number(latest.get()!.id),
        first = Number(cursor.get(version)?.last_id || 0) + 1;
      generations.forEach((g, i) => {
        db.prepare('INSERT OR IGNORE INTO dashboard_jobs VALUES(?,?,?,?,?)').run(version, g.source, g.generation, first + i, target);
        db.prepare('INSERT OR REPLACE INTO dashboard_replay VALUES(?,?,?)').run(version, g.source, g.generation);
      });
    }
    db.prepare('INSERT OR REPLACE INTO dashboard_registry VALUES(?,?)').run(version, JSON.stringify(kinds));
  }
  function step() {
    let last = Number(cursor.get(version)?.last_id || 0);
    if (pruned && last === Number(latest.get()!.id)) return { revision: last, pending: false };
    db.exec('BEGIN IMMEDIATE');
    try {
      reconcile();
      last = Number(cursor.get(version)?.last_id || 0);
      const high = Number(latest.get()!.id);
      let job = next.get(version);
      if (!job && high > last) {
        db.prepare(
          `INSERT INTO dashboard_jobs SELECT ?,source,generation,min(id),? FROM ingest_log
          WHERE id>? GROUP BY source,generation`,
        ).run(version, high, last);
        job = next.get(version);
      }
      if (job) {
        const keys = [version, job.source, job.generation];
        const failed = db.prepare('SELECT 1 FROM dashboard_errors WHERE version=? AND source=? AND generation=?').get(...keys);
        db.exec('SAVEPOINT projection');
        try {
          const replay = db.prepare('SELECT 1 FROM dashboard_replay WHERE version=? AND source=? AND generation=?').get(...keys);
          project(job, failed || replay ? 0 : last);
          db.prepare('DELETE FROM dashboard_errors WHERE version=? AND source=? AND generation=?').run(...keys);
        } catch (error) {
          db.exec('ROLLBACK TO projection');
          db.prepare('INSERT OR REPLACE INTO dashboard_errors VALUES(?,?,?,?,CURRENT_TIMESTAMP)').run(...keys, String(error));
        }
        db.exec('RELEASE projection');
        db.prepare('DELETE FROM dashboard_jobs WHERE version=? AND source=? AND generation=?').run(...keys);
        db.prepare('DELETE FROM dashboard_replay WHERE version=? AND source=? AND generation=?').run(...keys);
        const remaining = next.get(version);
        last = remaining ? Number(remaining.first_id) - 1 : Number(job.target);
        db.prepare('INSERT OR REPLACE INTO dashboard_cursor VALUES(?,?)').run(version, last);
      }
      const caughtUp = high === last;
      if (caughtUp && !pruned) prune();
      db.exec('COMMIT');
      if (caughtUp) pruned = true;
      return { revision: last, pending: !caughtUp };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function refresh() {
    let state = step();
    while (state.pending) state = step();
    return state.revision;
  }
  return Object.assign(refresh, { step });
}
