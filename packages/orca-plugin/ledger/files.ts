import { required } from './json.ts';
import { type Dirent, closeSync, fstatSync, openSync, readSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type { Capture, FileFilter, SqliteTable } from './adapter.ts';
import { sourceOf } from './registry.ts';
import { type Store, hash } from './store.ts';
const sqliteTables = 'sqlite-tables';

declare global {
  interface JSON {
    /** JSON.rawJSON (Node 21+): not in TypeScript's lib yet. */
    rawJSON(text: string): unknown;
  }
}

export function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

/** The Capture Strategy a registered source kind declares. */
function captureOf(kind: string): Capture {
  const source = sourceOf(kind);
  if (!source) {
    throw Error('unregistered source kind ' + kind);
  }
  return source.capture;
}

/** The files of a file source: its `.jsonl` (or `.json`) files, in subdirectories too for JSONL. */
export function* files(root: string, kind: string, onError: (dir: string, error: unknown) => void): Generator<string> {
  const capture = captureOf(kind);
  if (capture.strategy === sqliteTables) {
    throw Error(kind + ' is not a file source');
  }
  yield* walk(root, capture, capture.strategy === 'jsonl-append', onError);
}
function* walk(root: string, filter: FileFilter, recurse: boolean, onError: (dir: string, error: unknown) => void): Generator<string> {
  let entries: Dirent[];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if (!missing(error)) {
      onError(root, error);
    }
    return;
  }
  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      if (recurse) {
        yield* walk(path, filter, recurse, onError);
      }
    } else if (entry.isFile() && entry.name.endsWith(filter.extension)) {
      if (filter.exclude?.test(entry.name)) {
        continue;
      }
      yield path;
    }
  }
}

function stamp(path: string) {
  try {
    const s = statSync(path, { bigint: true });
    return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':');
  } catch (error) {
    if (missing(error)) {
      return '';
    }
    throw error;
  }
}

function rows(store: Store, source: number, generation: number, path: string, tables: SqliteTable[]) {
  const input = new DatabaseSync(path, { readOnly: true });
  try {
    for (const spec of tables) {
      const table = spec.name;
      if (!input.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) {
        if (spec.optional) {
          continue;
        }
        throw Error('missing source table ' + table);
      }
      const prior = store.db.prepare('SELECT last_id FROM watermarks WHERE source=? AND generation=? AND tbl=?').get(source, generation, table);
      const minimum = -9223372036854775808n;
      let high = prior ? BigInt(String(prior.last_id)) : minimum;
      let floor = high;
      const lookBack = BigInt(spec.lookBack ?? 0);
      if (lookBack) {
        floor = high > minimum + lookBack ? high - lookBack : minimum;
      }
      const only = spec.where ? ' AND ' + spec.where : '';
      function scan(after: bigint, filter = '', params: (string | bigint | null)[] = []) {
        const query = input.prepare(`SELECT rowid AS _rowid,* FROM ${table}
          WHERE rowid > ? ${only} ${filter} ORDER BY rowid LIMIT 128`);
        query.setReadBigInts(true);
        for (;;) {
          const page = query.all(after, ...params);
          if (!page.length) {
            break;
          }
          for (const { _rowid, ...row } of page) {
            after = _rowid as bigint;
            if (after > high) {
              high = after;
            }
            const data = JSON.stringify(row, (_: string, v: unknown) => {
              if (typeof v === 'bigint') {
                return JSON.rawJSON(v.toString());
              }
              if (v instanceof Uint8Array) {
                return { base64: Buffer.from(v).toString('base64') };
              }
              return v;
            });
            store.record(source, generation, `${table}/${String(after)}`, Buffer.from(data));
          }
        }
      }
      rescanChangedSessions(spec, input, table, store, source, generation, prior, scan, minimum, floor);
      scan(floor);
      if (!spec.full) {
        store.db.prepare('INSERT OR REPLACE INTO watermarks VALUES(?,?,?,?)').run(source, generation, table, String(high));
      }
    }
  } finally {
    input.close();
  }
}

function rescanChangedSessions(
  spec: SqliteTable,
  input: DatabaseSync,
  table: string,
  store: Store,
  source: number,
  generation: number,
  prior: Record<string, SQLOutputValue> | undefined,
  scan: (after: bigint, filter?: string, params?: (string | bigint | null)[]) => void,
  minimum: bigint,
  floor: bigint,
) {
  const fingerprint = spec.fingerprint;
  if (fingerprint) {
    const columns = input
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((c) => c.name);
    if ((fingerprint.requires ?? []).every((c) => columns.includes(c))) {
      const groups = input.prepare(fingerprint.sql).all();
      const save = store.db.prepare(`INSERT INTO message_sessions VALUES(?,?,?,?) ON CONFLICT
            DO UPDATE SET fingerprint=excluded.fingerprint WHERE fingerprint<>excluded.fingerprint`);
      for (const { session_id, ...counts } of groups) {
        const key = fingerprint.keyed === 'table' ? [table, session_id] : session_id;
        const changed = save.run(source, generation, JSON.stringify(key), JSON.stringify(counts)).changes;
        if (changed && prior) {
          scan(minimum, 'AND rowid <= ? AND session_id IS ?', [floor, session_id as string | null]);
        }
      }
    }
  }
}

function cursorTail(fd: number, offset: number) {
  const tail = Buffer.alloc(Math.min(offset, 64));
  if (readSync(fd, tail, 0, tail.length, offset - tail.length) !== tail.length) {
    throw Error('source shrank during checksum');
  }
  return tail;
}

export function ingestFile(store: Store, kind: string, path: string) {
  const fd = openSync(path, 'r');
  try {
    const s = fstatSync(fd, { bigint: true });
    const capture = captureOf(kind);
    const sqlite = capture.strategy === sqliteTables;
    const identity = (sqlite ? [s.dev, s.ino] : [s.dev, s.ino, s.birthtimeNs]).join(':');
    const signature = [identity, s.size, s.mtimeNs, s.ctimeNs, sqlite ? 'v2:' + stamp(path + '-wal') : ''].join('/');
    const id = store.source(kind, path);
    const cursor = required(store.db.prepare('SELECT c.*,s.source_gone_at FROM cursors c JOIN sources s ON s.id=c.source WHERE source=?').get(id));
    if (cursor.signature === signature && !cursor.source_gone_at) {
      return;
    }
    const size = Number(s.size);
    const oldIdentity = sqlite ? String(cursor.identity).split(':').slice(0, 2).join(':') : cursor.identity;
    let reset = oldIdentity !== identity || (!sqlite && size < Number(cursor.size));
    const whole = capture.strategy === 'json-whole';
    const jsonl = !sqlite && !whole;
    const priorOffset = Number(cursor.offset);
    let tail: Buffer = Buffer.alloc(0);
    ({ reset, tail } = checkTail(jsonl, reset, priorOffset, cursor, store, id, tail, fd));
    const generation = Number(cursor.generation) + Number(reset);
    let offset = reset ? 0 : Number(cursor.offset);
    if (capture.strategy === sqliteTables) {
      rows(store, id, generation, path, capture.tables);
    } else {
      ({ offset, tail } = appendFile(offset, whole, size, fd, store, id, generation, tail));
    }
    store.db
      .prepare('UPDATE cursors SET identity=?,generation=?,signature=?,size=?,offset=?,checksum=? WHERE source=?')
      .run(identity, generation, signature, size, offset, jsonl ? hash(tail) : null, id);
    store.db.prepare('UPDATE sources SET source_gone_at=NULL WHERE id=? AND source_gone_at IS NOT NULL').run(id);
  } finally {
    closeSync(fd);
  }
}

function appendFile(offset: number, whole: boolean, size: number, fd: number, store: Store, id: number, generation: number, tail: Buffer) {
  let position = offset;
  let pending: Buffer[] = [];
  if (whole) {
    position = 0;
  }
  while (position < size) {
    const buffer = Buffer.allocUnsafe(Math.min(1024 * 1024, size - position));
    const n = readSync(fd, buffer, 0, buffer.length, position);
    if (!n) {
      throw Error('source shrank during read');
    }
    position += n;
    const bytes = buffer.subarray(0, n);
    const end = whole ? -1 : bytes.lastIndexOf(10);
    if (end >= 0) {
      pending.push(bytes.subarray(0, end + 1));
      const chunk = Buffer.concat(pending);
      store.record(id, generation, String(offset), chunk);
      tail = Buffer.from(chunk.length >= 64 ? chunk.subarray(-64) : Buffer.concat([tail, chunk]).subarray(-64));
      offset = position - n + end + 1;
      pending = [];
    }
    if (end + 1 < n) {
      pending.push(bytes.subarray(end + 1));
    }
  }
  if (whole) {
    store.record(id, generation, 'file', Buffer.concat(pending));
  }
  return { offset, tail };
}

function checkTail(
  jsonl: boolean,
  reset: boolean,
  priorOffset: number,
  cursor: Record<string, SQLOutputValue>,
  store: Store,
  id: number,
  tail: Buffer,
  fd: number,
) {
  if (jsonl && !reset && priorOffset > 0) {
    let checksum = cursor.checksum;
    if (!checksum) {
      // Old ledgers already contain the committed bytes needed for this first comparison.
      const tails = store.db
        .prepare(
          `SELECT substr(bytes,-64) AS tail FROM versions JOIN archive.blobs USING(hash)
          WHERE source=? AND generation=? ORDER BY CAST(item AS INTEGER) DESC LIMIT 64`,
        )
        .all(id, cursor.generation);
      checksum = hash(Buffer.concat(tails.reverse().map((r) => Buffer.from(r.tail as Uint8Array))).subarray(-64));
    }
    tail = cursorTail(fd, priorOffset);
    reset = hash(tail) !== checksum;
    if (reset) {
      tail = Buffer.alloc(0);
    }
  }
  return { reset, tail };
}
