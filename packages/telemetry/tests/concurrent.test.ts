import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { readSpans } from '../src/index.ts';
import { freshDb } from './fixtures.ts';

test('processes writing at once to a new database lose nothing', async () => {
  const db = freshDb();
  const child = join(import.meta.dirname, 'concurrent-child.ts');
  await Promise.all(Array.from({ length: 8 }, (_, writer) => promisify(execFile)(process.execPath, [child, db, `w${String(writer)}`, '25'])));
  assert.equal(readSpans(db).length, 200);
});
