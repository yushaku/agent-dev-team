import './team-env.ts'; // first, and bare: a named import that nothing uses is dropped by some TypeScript transforms
import { array, unknown, text, required, object } from '../json.ts';
import { hermesSession, hermesMessage, parseHermes } from '../adapters/hermes.ts';
import { sessionJson } from '../session-json.ts';
import { golden } from './golden.ts';
import { type TestContext, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { hostname, tmpdir, type as osType } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '../store.ts';
import { ingestFile } from '../files.ts';
import { projections, PARSER_VERSION } from '../derived.ts';
import { parseFile } from '../registry.ts';
import { build } from '../dashboard.ts';
import { summary, markdown, runDetail } from '../insights.ts';
import { createApi } from '../api.ts';
import { discover } from '../commands.ts';
import { home, NO_REPO, repoOf, skillDoc } from '../metadata.ts';
import { calls, now } from './orca-run-calls.ts';

const fixtures = join(import.meta.dirname, 'fixtures/branch-switch');
function scratch(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'api-golden-'));
  const store = new Store(root);
  t.after(() => {
    store.db.close();
    rmSync(root, { recursive: true, force: true });
  });
  return { root, store };
}
void test('archived sessions and snapshots match Python across branch changes, appends, deletion and parser rebuild', (t) => {
  const { root, store } = scratch(t),
    refresh = projections(store),
    files: string[] = [];
  for (const agent of ['claude', 'codex']) {
    const path = join(root, agent + '.jsonl'),
      bytes = readFileSync(join(fixtures, agent + '_branch_switch.jsonl'));
    writeFileSync(path, bytes);
    files.push(path);
    ingestFile(store, agent, path);
    refresh();
    const expected = golden('session-' + agent, root);
    const row = store.db.prepare("select data from dashboard_sessions where json_extract(data,'$.agent')=?").get(agent);
    assert.ok(row);
    assert.deepEqual(sessionJson(String(row.data)), expected);
  }
  const now = Date.parse('2026-11-13T23:59:59Z') / 1000;
  const expected = required(array(unknown)(golden('build-branch-switch', root)));
  const actual = build(store, 7, now);
  // build_ms is wall-clock time, so it is dropped before comparing; the typed field itself is not optional.
  Reflect.deleteProperty(actual, 'build_ms');
  // `agents` (Orca's installed-agent labels) is new since the Python golden files and empty here.
  assert.deepEqual(actual.agents, []);
  Reflect.deleteProperty(actual, 'agents');
  assert.ok(actual.sources.length >= 6, 'the source list is new since the Python golden files');
  Reflect.deleteProperty(actual, 'sources');
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected[0]);
  const result = summary(actual, new URLSearchParams());
  assert.deepEqual(JSON.parse(JSON.stringify(result)), expected[1]);
  assert.equal(markdown(result), expected[2]);
  appendFileSync(files[1], '{"type":"token_usage_record","payload":{"usage":{"input_tokens":19}}}\n');
  ingestFile(store, 'codex', files[1]);
  unlinkSync(files[0]);
  unlinkSync(files[1]);
  refresh();
  const all = () => store.db.prepare('SELECT data FROM dashboard_sessions WHERE version=? ORDER BY source').all(PARSER_VERSION);
  const before = all();
  assert.equal(before.length, 2);
  assert.equal(sessionJson(String(before[1].data)).spans.at(-1)?.tokens.fresh, 19);
  store.db.exec('UPDATE dashboard_cursor SET version=0; UPDATE dashboard_sessions SET version=0');
  refresh();
  assert.deepEqual(all(), before);
});
void test('JCode and Hermes use the Python parser contract', (t) => {
  const { root } = scratch(t);
  for (const [agent, name, doc] of [
    [
      'jcode',
      'session.json',
      JSON.stringify({
        id: 'j',
        messages: [{ role: 'assistant', timestamp: '2026-11-13T10:00:00Z', token_usage: { input_tokens: 6 } }],
      }),
    ],
  ]) {
    const path = join(root, name);
    writeFileSync(path, doc);
    assert.deepEqual(parseFile(agent, path, doc), golden('parse-' + agent, root));
  }
  const expected = required(array(unknown)(golden('hermes-contract', root)));
  const head = hermesSession(expected[0]);
  assert.ok(head);
  assert.deepEqual(parseHermes(head, array(hermesMessage)(expected[1]) || []), expected[2]);
});
void test('the in-process routes answer the panel: data, skill documents and CLI tools, and nothing else', async (t) => {
  const { store, root } = scratch(t);
  const api = createApi(store);
  t.after(() => api.close());
  const get = (path: string) => {
    const route = api.routes[path.split('?')[0]];
    return route({ method: 'GET' }, new URL('http://x' + path));
  };
  assert.deepEqual(Object.keys(api.routes).sort(), ['/api/cli-tools', '/api/data', '/api/team/skill']);
  assert.equal(((await get('/api/team/skill?name=..')) as Response).status, 400);
  assert.equal(object(await ((await get('/api/data?days=200')) as Response).json()).days, 90);
  const p = join(root, 'bin');
  mkdirSync(p);
  writeFileSync(join(p, 'hello'), 'test', { mode: 0o755 });
  const cli = discover(p),
    old = object(golden('cli-discover', root));
  // Host metadata describes the machine that runs the test, not the one that recorded the golden file: the contract
  // is that it names this machine, so assert that and then compare the rest.
  assert.equal(cli.machine, hostname());
  assert.equal(cli.system, osType());
  assert.equal(typeof cli.generated_at, 'number');
  cli.generated_at = Number(old.generated_at);
  cli.machine = text(old.machine);
  cli.system = text(old.system);
  assert.deepEqual(JSON.parse(JSON.stringify(cli)), old);
  const name = 'team-builder';
  const doc = skillDoc(name);
  assert.deepEqual(doc, golden('skill-doc-team-builder', root));
});
void test('archived Orca requests and agent run match Python JSON and Markdown', (t) => {
  const { root, store } = scratch(t);
  for (const [cmd, data] of Object.entries(calls)) {
    const args = archiveArgs(cmd);
    store.record(store.source('orca', JSON.stringify([cmd, ...args])), 1, 'result', Buffer.from(JSON.stringify(data)));
  }
  const fixture = join(root, 'orca.json');
  writeFileSync(fixture, JSON.stringify(calls));
  const expected = required(array(unknown)(golden('orca-runs-run-detail', root)));
  projections(store)();
  const data = build(store, 7, now);
  assert.deepEqual(JSON.parse(JSON.stringify(data.orca.runs)), expected[0]);
  const r = runDetail(data, 'run_a');
  assert.deepEqual(JSON.parse(JSON.stringify(r)), expected[1]);
  assert.ok(r);
  assert.equal(markdown(r), expected[2]);
});

void test('a Gate 2 opened by team accept on a review Task is a delivery gate', (t) => {
  const { store } = scratch(t);
  const date = '2026-11-13T00:00:00Z',
    now = Date.parse(date) / 1000 + 600;
  const calls = {
    'run-list': { runs: [{ id: 'run_a', created_at: date, objective: 'sample' }] },
    'task-list': {
      tasks: [
        { id: 'task_r', task_title: 'reviewer: one', status: 'completed', created_at: date, spec: 'Measurement: {"kind":"review","round":null,"cause":null}' },
      ],
    },
    'worker-list': { workers: [] },
    'gate-list': {
      gates: [{ id: 'g', task_id: 'task_r', question: '[gate2] Gate 2: accept this delivery? (material: r.md)', status: 'pending', created_at: date }],
    },
    inbox: { messages: [] },
  };
  for (const [cmd, data] of Object.entries(calls)) {
    const args = cmd === 'run-list' ? ['--page', '0'] : ['--run', 'run_a'];
    store.record(store.source('orca', JSON.stringify([cmd, ...args])), 1, 'result', Buffer.from(JSON.stringify(data)));
  }
  projections(store)();
  const r = runDetail(build(store, 7, now), 'run_a');
  assert.ok(r);
  assert.equal(r.gates[0].stage, 'delivery');
});
void test('SQLite row corrections update only the affected session and RTK commands match Python', (t) => {
  const { store, root } = scratch(t),
    refresh = projections(store);
  const source = store.source('hermes', 'removed.db'),
    rtk = store.source('rtk', 'removed-rtk.db');
  const put = (id: number, item: string, row: unknown) => store.record(id, 1, item, Buffer.from(JSON.stringify(row)));
  for (const id of ['a', 'b']) {
    put(source, 'sessions/' + id, { id, started_at: 100, input_tokens: 5 });
  }
  put(source, 'messages/1', { session_id: 'a', role: 'user', content: 'before', timestamp: 101, active: 1 });
  const expected = required(array(unknown)(golden('rtk-commands', root)));
  required(array(unknown)(expected[0])).forEach((r, i) => put(rtk, 'commands/' + String(i), r));
  refresh();
  assert.deepEqual(JSON.parse(JSON.stringify(build(store, 14, 120).rtk)), expected[1]);
  store.db.exec(
    "CREATE TEMP TRIGGER untouched BEFORE INSERT ON dashboard_sessions WHEN NEW.sid='b' BEGIN SELECT RAISE(ABORT,'unrelated session replayed');END;",
  );
  put(source, 'messages/1', { session_id: 'a', role: 'user', content: 'after', timestamp: 101, active: 1 });
  refresh();
  const corrected = store.db.prepare("SELECT data FROM dashboard_sessions WHERE sid='a'").get();
  assert.ok(corrected);
  assert.equal(sessionJson(String(corrected.data)).preview, 'after');
});

/** A checkout with a linked worktree directory `alias` on branch feat/feature-name, a Codex session in it and the golden Orca Run linked to it. */
function aliasWorld(t: TestContext, withReports: boolean) {
  const { root, store } = scratch(t);
  const checkout = join(root, 'proj');
  mkdirSync(join(checkout, '.git/worktrees/alias'), { recursive: true });
  writeFileSync(join(checkout, '.git/worktrees/alias/commondir'), '../..');
  const worktree = join(root, 'wt/alias');
  mkdirSync(worktree, { recursive: true });
  writeFileSync(join(worktree, '.git'), 'gitdir: ' + join(checkout, '.git/worktrees/alias'));
  if (withReports) {
    // The reports folder is named for the branch (feature-name), not for the worktree directory (alias).
    mkdirSync(join(checkout, '.team/feature-name/reports'), { recursive: true });
    for (const n of ['04-builder-r1.md', '06-builder-r2.md', '05-reviewer-r1.md']) {
      writeFileSync(join(checkout, '.team/feature-name/reports', n), 'report');
    }
    // Sessions of the same Run on the default branch must not let that branch's folder (six rounds) override the feature's.
    mkdirSync(join(checkout, '.team/main/reports'), { recursive: true });
    for (let i = 1; i <= 6; i++) {
      writeFileSync(join(checkout, '.team/main/reports', `0${String(i)}-builder-r${String(i)}.md`), 'report');
    }
    const onMain = join(root, 'codex-main.jsonl');
    writeFileSync(
      onMain,
      [
        { type: 'session_meta', timestamp: '2026-11-13T00:00:30Z', payload: { id: 'm', cwd: worktree, git: { branch: 'main' } } },
        { type: 'token_usage_record', timestamp: '2026-11-13T00:00:40Z', payload: { usage: { input_tokens: 2 } } },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n',
    );
    ingestFile(store, 'codex', onMain);
  }
  const session = join(root, 'codex.jsonl');
  writeFileSync(
    session,
    [
      { type: 'session_meta', timestamp: '2026-11-13T00:00:10Z', payload: { id: 's', cwd: worktree, git: { branch: 'feat/feature-name' } } },
      { type: 'token_usage_record', timestamp: '2026-11-13T00:00:20Z', payload: { usage: { input_tokens: 5 } } },
    ]
      .map((x) => JSON.stringify(x))
      .join('\n') + '\n',
  );
  ingestFile(store, 'codex', session);
  const noFolder = join(root, 'pi.jsonl'),
    at = (second: number) => `2026-11-13T00:00:${String(second)}.000Z`,
    message = (id: string, second: number, body: Record<string, unknown>) => ({ type: 'message', id, parentId: null, timestamp: at(second), message: body });
  const command = 'orca orchestration task-create --run run_a --spec Work';
  writeFileSync(
    noFolder,
    [
      { type: 'session', version: 3, id: 'no-folder', timestamp: at(10) },
      message('use', 11, { role: 'assistant', content: [{ type: 'toolCall', id: 'c', name: 'bash', arguments: { command } }] }),
      message('work', 12, { role: 'assistant', provider: 'p', model: 'm', usage: { input: 3 }, content: [] }),
    ]
      .map((x) => JSON.stringify(x))
      .join('\n') + '\n',
  );
  ingestFile(store, 'pi', noFolder);
  const recorded = structuredClone(calls);
  recorded['worker-show'].worker.worktreeId = 'root::' + worktree;
  for (const [cmd, data] of Object.entries(recorded)) {
    const args = archiveArgs(cmd);
    store.record(store.source('orca', JSON.stringify([cmd, ...args])), 1, 'result', Buffer.from(JSON.stringify(data)));
  }
  projections(store)();
  const data = build(store, 7, now);
  assert.ok(data.sessions.length >= 1 && data.sessions.every((x) => x.run_id === 'run_a'), 'the sessions are linked to the Run');
  assert.equal(data.orca.runs[0].tasks[0].worktree, 'alias', 'the worktree directory differs from the branch');
  return data;
}

void test('a Run finds its reports-based fix rounds through the recorded branch when the worktree directory has another name', (t) => {
  const data = aliasWorld(t, true);
  const run = data.orca.runs[0];
  assert.deepEqual(run.fix_rounds, { count: 2, source: 'reports' }, "two feature rounds, not the default branch folder's six");
  assert.equal(runDetail(data, 'run_a')?.run.fix_rounds, 2);
  assert.equal(runDetail(data, 'run_a')?.run.fix_rounds_source, 'reports');
  assert.equal(run.stage, 'unknown', 'no Git ancestry marks it merged');
  assert.equal('delivered' in run, false);
  assert.equal('feature_runs' in run, false);
  assert.equal('features' in data, false, 'the snapshot has no features');
});

void test('a Run without reports keeps the Task Measurement rounds, from no Git source', (t) => {
  const data = aliasWorld(t, false);
  assert.equal(data.orca.runs[0].fix_rounds, undefined, 'no reports: nothing is recorded as a report count');
  const detail = runDetail(data, 'run_a');
  assert.equal(detail?.run.fix_rounds, 1, 'the measured round of the one fix Task');
  assert.equal(detail.run.fix_rounds_source, 'measurement');
  assert.equal(data.orca.runs[0].stage, 'unknown');
  assert.equal('features' in data, false);
});

void test('a ledger that still has dashboard_git tables from an older build ingests and builds', (t) => {
  const { root, store } = scratch(t);
  store.db.exec(`CREATE TABLE dashboard_git(repo TEXT,head TEXT,version INTEGER,value TEXT,PRIMARY KEY(repo,head,version));
    CREATE TABLE dashboard_git_attempts(repo TEXT PRIMARY KEY,at INTEGER);
    INSERT INTO dashboard_git VALUES('r','h',1,'{}')`);
  const path = join(root, 'codex.jsonl');
  writeFileSync(path, '{"type":"token_usage_record","timestamp":"2026-11-13T00:00:20Z","payload":{"usage":{"input_tokens":3}}}\n');
  ingestFile(store, 'codex', path);
  projections(store)();
  assert.equal(build(store, 7, now).sessions.length, 1);
  assert.equal(store.db.prepare('SELECT count(*) n FROM dashboard_git').get()?.n, 1, 'the old rows are left alone');
});
void test('OpenCode sessions come from its SQLite tables and follow rows updated in place', (t) => {
  const { root, store } = scratch(t),
    path = join(root, 'opencode.db'),
    db = new DatabaseSync(path),
    now = Date.now();
  t.after(() => {
    db.close();
  });
  db.exec(`CREATE TABLE session_v2(id TEXT PRIMARY KEY,parent_id TEXT,directory TEXT,title TEXT,agent TEXT,model TEXT,
      tokens_input INTEGER,tokens_output INTEGER,tokens_reasoning INTEGER,tokens_cache_read INTEGER,tokens_cache_write INTEGER,
      time_created INTEGER,time_updated INTEGER);
    CREATE TABLE session_message(id TEXT PRIMARY KEY,session_id TEXT,type TEXT,seq INTEGER,time_created INTEGER,time_updated INTEGER,data TEXT);
    CREATE TABLE session_part(message_id TEXT,session_id TEXT,ordinal INTEGER,type TEXT,call_id TEXT,time_created INTEGER,time_updated INTEGER,data TEXT,
      PRIMARY KEY(message_id,ordinal));`);
  const model = JSON.stringify({ id: 'm', providerID: 'p' });
  db.prepare('INSERT INTO session_v2 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    'ses',
    null,
    '/repo',
    'Title',
    'build',
    model,
    0,
    0,
    0,
    0,
    0,
    now - 5000,
    now - 3000,
  );
  const message = db.prepare('INSERT INTO session_message VALUES(?,?,?,?,?,?,?)');
  message.run('u1', 'ses', 'user', 1, now - 4000, now - 4000, JSON.stringify({ text: 'role: builder\nYour task ID is: task_abc' }));
  const assistant = (tokens: object) => JSON.stringify({ time: { created: now - 3000 }, model: { id: 'm', providerID: 'p', variant: 'high' }, tokens });
  message.run('a1', 'ses', 'assistant', 2, now - 3000, now - 3000, assistant({ input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }));
  db.prepare('INSERT INTO session_part VALUES(?,?,?,?,?,?,?,?)').run(
    'a1',
    'ses',
    0,
    'tool',
    'c1',
    now - 2500,
    now - 2500,
    JSON.stringify({ type: 'tool', name: 'skill', state: { status: 'completed', input: { name: 'tdd' } } }),
  );
  db.prepare('INSERT INTO session_part VALUES(?,?,?,?,?,?,?,?)').run(
    'a1',
    'ses',
    1,
    'tool',
    'c2',
    now - 2400,
    now - 2400,
    JSON.stringify({ type: 'tool', name: 'skill', state: { status: 'completed', input: { id: 'qc' } } }),
  );
  ingestFile(store, 'opencode', path);
  const refresh = projections(store);
  refresh();
  assert.equal(build(store, 7).sessions.length, 0, 'a message still streaming has no usage yet');
  db.prepare('UPDATE session_message SET data=?,time_updated=? WHERE id=?').run(
    assistant({ input: 10, output: 3, reasoning: 1, cache: { read: 5, write: 0 } }),
    now - 1000,
    'a1',
  );
  db.prepare('UPDATE session_v2 SET tokens_input=13,tokens_output=4,tokens_reasoning=1,tokens_cache_read=5,time_updated=? WHERE id=?').run(now, 'ses');
  ingestFile(store, 'opencode', path);
  refresh();
  const data = build(store, 7);
  assert.equal(data.sessions.length, 1);
  const row = data.sessions[0];
  assert.equal(row.agent, 'opencode');
  assert.equal(row.id, 'ses');
  assert.equal(row.cwd, '/repo');
  assert.equal(row.title, 'Title');
  assert.equal(row.originator, 'opencode:build');
  assert.equal(row.calls, 2, 'the completed message, plus the usage only the session totals hold');
  assert.deepEqual([row.fin, row.cr, row.cw, row.out], [13, 5, 0, 5], 'session totals: reasoning counts as output');
  const parsed = sessionJson(String(store.db.prepare("SELECT data FROM dashboard_sessions WHERE sid='ses'").get()?.data));
  assert.deepEqual(
    parsed.tasks.map((x) => x[0]),
    ['task_abc'],
  );
  assert.equal(parsed.role_line, 'builder');
  assert.deepEqual(
    parsed.skills.map((x) => x[0]),
    ['tdd', 'qc'],
    'OpenCode 2 names the skill in input.id',
  );
  assert.deepEqual(parsed.spans.at(-1), {
    ts: parsed.spans.at(-1)?.ts,
    model: 'p/m',
    effort: 'high',
    tokens: { fresh: 10, cacheRead: 5, cacheWrite: 0, output: 4, reasoning: 1 },
    key: 'oc:a1',
    kind: 'call',
  });
});

void test('query worker follows appended history without HTTP requests', async (t) => {
  const { root, store } = scratch(t);
  const path = join(root, 'background.jsonl');
  const line = '{"type":"token_usage_record","payload":{"usage":{"input_tokens":17}}}\n';
  writeFileSync(path, line);
  ingestFile(store, 'codex', path);
  const api = createApi(store);
  async function waitForCalls(count: number, until = Date.now() + 10000): Promise<void> {
    if (Date.now() >= until) {
      assert.fail('background ingest cursor did not advance');
    }
    if (store.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='dashboard_sessions'").get()) {
      const row = store.db.prepare('SELECT data FROM dashboard_sessions WHERE version=?').get(PARSER_VERSION);
      if (row && sessionJson(String(row.data)).spans.length === count) {
        return;
      }
    }
    await new Promise((done) => setTimeout(done, 25));
    return waitForCalls(count, until);
  }
  try {
    await waitForCalls(1);
    appendFileSync(path, line);
    ingestFile(store, 'codex', path);
    await waitForCalls(2);
  } finally {
    await api.close();
  }
});

function archiveArgs(cmd: string) {
  if (cmd === 'run-list') {
    return ['--page', '0'];
  }
  return cmd === 'worker-show' ? ['--dispatch', 'd'] : ['--run', 'run_a'];
}

void test('historical date ranges include their whole last day and exclude later usage and tools', (t) => {
  const { root, store } = scratch(t);
  const selectedDate = '2026-11-10';
  const path = join(root, 'range.jsonl');
  const source = readFileSync(join(fixtures, 'claude_branch_switch.jsonl'), 'utf8');
  const first = source.replaceAll('2026-11-13', selectedDate);
  const later = source
    .replaceAll('2026-11-13', '2026-11-11')
    .replaceAll('"m1"', '"later1"')
    .replaceAll('"m2"', '"later2"')
    .replaceAll('code-review', 'later-skill');
  writeFileSync(path, first + '\n' + later);
  ingestFile(store, 'claude', path);
  projections(store)();
  const end = new Date('2026-11-10T23:59:59.999').getTime() / 1000;
  const data = build(store, 1, end + 86400 * 7, end);
  assert.deepEqual(data.dates, [selectedDate]);
  assert.ok(data.sessions.length > 0);
  for (const session of data.sessions) {
    assert.deepEqual(Object.keys(session.days), [selectedDate]);
    assert.equal(session.skills['later-skill'], undefined);
  }
  const all = build(store, 2, end + 86400 * 7, end + 86400);
  assert.ok(all.sessions.reduce((n, s) => n + s.total, 0) > data.sessions.reduce((n, s) => n + s.total, 0));
  assert.equal(data.generated_at, end + 86400 * 7);
});

void test('only a Git checkout, or a deleted Orca worktree, counts as a repo', (t) => {
  const { root } = scratch(t);
  const main = join(root, 'project'),
    linked = join(root, 'feature'),
    gitdir = join(main, '.git/worktrees/feature');
  mkdirSync(join(main, 'src'), { recursive: true });
  mkdirSync(gitdir, { recursive: true });
  mkdirSync(linked);
  writeFileSync(join(gitdir, 'commondir'), '../..');
  writeFileSync(join(linked, '.git'), 'gitdir: ' + gitdir);
  assert.deepEqual(repoOf(join(main, 'src')), ['project', '(main)']);
  assert.deepEqual(repoOf(linked), ['project', 'feature']);
  assert.deepEqual(repoOf(join(home, 'orca/workspaces/gone-project/gone-feature')), ['gone-project', 'gone-feature']);
  assert.deepEqual(repoOf(join(root, 'Downloads')), [NO_REPO, join(root, 'Downloads')]);
  assert.deepEqual(repoOf(join(home, 'no-such-folder/notes')), [NO_REPO, '~/no-such-folder/notes']);
  assert.deepEqual(repoOf(''), [NO_REPO, '?']);
});

void test('a session without a folder counts in the repo of the Run it worked on', (t) => {
  const row = aliasWorld(t, false).sessions.find((s) => s.agent === 'pi');
  assert.ok(row);
  assert.equal(row.cwd, null);
  assert.deepEqual([row.run_id, row.repo, row.worktree], ['run_a', 'proj', '?']);
});
