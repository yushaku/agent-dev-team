import './team-env.ts'; // first: the team root is read when modules load
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { build } from '../dashboard.ts';
import { projections } from '../derived.ts';
import { readSources, recordRoots, SOURCE_NOTES, SOURCE_PATHS } from '../sources.ts';
import { Store } from '../store.ts';
const jcodeHere = 'jcode-here';

function scratch(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'sources-'));
  const store = new Store(join(root, 'ledger'));
  t.after(() => {
    store.db.close();
    rmSync(root, { recursive: true });
  });
  projections(store)();
  return { root, store };
}

void test('the snapshot lists every source the ledger reads, with path, file count and accounting note', (t) => {
  const { store } = scratch(t);
  const sources = build(store, 7).sources;
  assert.deepEqual(
    sources.map((s) => s.kind),
    [...Object.keys(SOURCE_PATHS), 'orca'],
    'claude, codex, jcode, pi, hermes, rtk, opencode, commandcode and orca',
  );
  for (const s of sources) {
    assert.ok(s.note.length > 20 && s.note === SOURCE_NOTES[s.kind], s.kind + ' has its note');
    assert.equal(s.present, false);
    assert.equal(s.files, ['claude', 'codex', 'jcode', 'pi', 'commandcode'].includes(s.kind) ? 0 : null, 'only file sources have a file count');
  }
  assert.ok(sources.find((s) => s.kind === 'claude')?.path.startsWith('~/'), 'the home directory is shown as ~');
});

void test('the configured roots, not the defaults, are what the methodology shows, and archived files are counted', (t) => {
  const { root, store } = scratch(t);
  recordRoots(store, { AGENT_LEDGER_JCODE: join(root, jcodeHere), AGENT_LEDGER_ORCA: '/opt/orca' });
  store.source('jcode', join(root, jcodeHere, 'a.json'));
  const sources = readSources(store.db);
  assert.equal(sources.find((s) => s.kind === 'jcode')?.path, join(root, jcodeHere));
  assert.equal(sources.find((s) => s.kind === 'jcode')?.files, 1);
  assert.equal(sources.find((s) => s.kind === 'jcode')?.present, true);
  assert.equal(sources.find((s) => s.kind === 'orca')?.path, '/opt/orca');
  assert.equal(sources.find((s) => s.kind === 'codex')?.path, '~/' + SOURCE_PATHS.codex, 'unset roots keep the default under ~');
  assert.ok(homedir().length > 1);
});

void test('databases and Orca answers have no file count', (t) => {
  const { root, store } = scratch(t);
  store.source('hermes', join(root, 'state.db'));
  store.source('opencode', join(root, 'opencode.db'));
  store.source('orca', 'run-list');
  const by = Object.fromEntries(readSources(store.db).map((s) => [s.kind, s]));
  assert.equal(by.opencode.files, null);
  assert.equal(by.opencode.present, true);
  assert.equal(by.hermes.files, null);
  assert.equal(by.hermes.present, true);
  assert.equal(by.orca.files, null);
  assert.equal(by.orca.present, true);
});

void test('each source carries the public id and colour its adapter declares', (t) => {
  const { store } = scratch(t);
  const by = Object.fromEntries(readSources(store.db).map((s) => [s.kind, s]));
  assert.equal(by.commandcode.id, 'command-code', 'the methodology entry matches the usage label');
  assert.equal(by.claude.colour, 'var(--mauve)');
  assert.equal(by.codex.colour, 'var(--green)');
  assert.equal(by.hermes.colour, 'var(--peach)');
  assert.equal(by.opencode.colour, 'var(--blue)');
  assert.equal(by.pi.colour, null, 'an Agent without a declared colour is hash-coloured by the frontend');
  assert.deepEqual([by.rtk.id, by.rtk.colour, by.orca.id, by.orca.colour], ['rtk', null, 'orca', null], 'RTK and Orca are not Agents');
  assert.deepEqual(
    readSources(store.db)
      .filter((s) => s.colour)
      .map((s) => s.id),
    ['claude', 'codex', 'hermes', 'opencode'],
    'the legacy order is the registry order',
  );
});
