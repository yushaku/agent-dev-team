import assert from 'node:assert/strict';
import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { appendTelemetry, readSpans } from '../src/index.ts';
import { migrate, MIGRATIONS } from '../src/schema.ts';
import { freshDb, resource, span } from './fixtures.ts';

const names = (db: DatabaseSync, type: string) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = ? AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all(type)
    .map((row) => row['name']);
const version = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()?.['user_version'];

test('the first write creates the tables and sets the version', () => {
  const path = freshDb();
  appendTelemetry(path, { resource });
  const db = new DatabaseSync(path);
  assert.deepEqual(names(db, 'table'), ['logs', 'metric_points', 'resources', 'span_events', 'spans']);
  assert.equal(version(db), MIGRATIONS.length);
});

test('reads by time, trace, feature, run and ticket use an index', () => {
  const path = freshDb();
  appendTelemetry(path, { resource });
  const db = new DatabaseSync(path);
  const reads = [
    'start_ns >= 1',
    "trace_id = 't'",
    `json_extract(attributes, '$."team.feature"') = 'f'`,
    `json_extract(attributes, '$."team.run_id"') = 'r'`,
    `json_extract(attributes, '$."team.ticket"') = '1'`,
  ];
  for (const where of reads) {
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT * FROM spans WHERE ${where}`).all();
    assert.match(String(plan[0]?.['detail']), /USING INDEX/, where);
  }
});

test('a database that can never be written fails at once, without waiting for a lock', () => {
  const path = freshDb();
  mkdirSync(dirname(path), { recursive: true });
  const empty = new DatabaseSync(path);
  empty.exec('CREATE TABLE unrelated (a)');
  empty.close();
  chmodSync(path, 0o444);
  const started = Date.now();
  const result = appendTelemetry(path, { resource });
  assert.match(result.ok ? '' : result.error, /readonly/);
  assert.ok(Date.now() - started < 1000);
});

test('an older database is upgraded in place and keeps its rows', () => {
  const path = freshDb();
  appendTelemetry(path, { resource, spans: [span()] });
  const db = new DatabaseSync(path);
  migrate(db, [...MIGRATIONS, 'ALTER TABLE spans ADD COLUMN added TEXT']);
  assert.equal(version(db), MIGRATIONS.length + 1);
  assert.equal(db.prepare('SELECT name, added FROM spans').get()?.['name'], 'team dispatch');
});

test('a failed upgrade changes nothing', () => {
  const db = new DatabaseSync(':memory:');
  assert.throws(() => {
    migrate(db, ['CREATE TABLE one (a)', 'not sql']);
  });
  assert.deepEqual([version(db), names(db, 'table')], [0, []]);
});

test('a database from a newer version is left alone', () => {
  const path = freshDb();
  mkdirSync(dirname(path), { recursive: true });
  new DatabaseSync(path).exec('PRAGMA user_version = 99');
  const result = appendTelemetry(path, { resource, spans: [span()] });
  assert.match(result.ok ? '' : result.error, /version 99/);
  assert.throws(() => readSpans(path), /version 99/);
  assert.deepEqual(names(new DatabaseSync(path), 'table'), []);
});
