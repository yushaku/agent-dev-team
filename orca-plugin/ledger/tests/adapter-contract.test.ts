import './team-env.ts'; // first: the team root is read when modules load
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import type { AgentAdapter } from '../adapter.ts';
import { cycle } from '../cycle.ts';
import { build } from '../dashboard.ts';
import { projections } from '../derived.ts';
import { ADAPTERS, SOURCES } from '../registry.ts';
import { applyTool, finish, json, newSession, span, standardTools, tsOf } from '../session.ts';
import { Store } from '../store.ts';

// "Adding an Agent is one adapter plus one registry line": a made-up Agent is registered the way registry.ts does it (by
// putting it in ADAPTERS and SOURCES) and has to reach the snapshot with no shared module edited.
const now = Date.parse('2026-11-13T12:00:00Z') / 1000;
const stamp = (n: number) => new Date((now - 3600 + n) * 1000).toISOString();
const fake: AgentAdapter = {
  kind: 'fakeagent',
  id: 'fake-agent',
  colour: 'var(--teal)',
  root: '.fake/sessions',
  note: 'One JSON line per turn: input, output and the tools it called (fixture).',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  tools: standardTools,
  parse(path, text) {
    const s = newSession('fake-agent', path.split('/').at(-1)!.replace(/\.jsonl$/, ''));
    for (const line of text.split('\n')) {
      const d = json(line);
      if (!d) continue;
      const ts = tsOf(d.at);
      s.start ??= ts;
      s.end = ts;
      s.spans.push(span(ts, d.model, null, [d.in, 0, 0, d.out, 0], d.id, 'call'));
      for (const t of d.tools || []) applyTool(s, standardTools(t.name, t.args), ts);
    }
    return finish(s, 'fixture prompt');
  },
};

function world(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'contract-'));
  const store = new Store(join(root, 'ledger'));
  const env: NodeJS.ProcessEnv = { AGENT_LEDGER_ORCA: join(root, 'no-orca') };
  for (const { kind } of SOURCES) env['AGENT_LEDGER_' + kind.toUpperCase()] = join(root, 'empty', kind);
  ADAPTERS.push(fake);
  SOURCES.push(fake);
  t.after(() => {
    for (const list of [ADAPTERS, SOURCES]) if (list.includes(fake)) list.splice(list.indexOf(fake), 1);
    store.db.close();
    rmSync(root, { recursive: true });
  });
  const dir = join(root, 'fake');
  mkdirSync(dir);
  env.AGENT_LEDGER_FAKEAGENT = dir;
  const turns = [
    { id: 't1', at: stamp(1), model: 'fake-model', in: 100, out: 20, tools: [{ name: 'activate_skill', args: { name: 'tdd' } }, { name: 'Read', args: { path: 'a.ts' } }] },
    { id: 't2', at: stamp(2), model: 'fake-model', in: 50, out: 10 },
  ];
  writeFileSync(join(dir, 's1.jsonl'), turns.map((x) => JSON.stringify(x)).join('\n') + '\n');
  return { root, store, env };
}

test('a registered fake Agent flows from its files into the snapshot without editing a shared module', async (t) => {
  const { store, env } = world(t);
  await cycle(store, env);
  projections(store)();
  const data = build(store, 7, now);
  const session = data.sessions.find((s) => s.agent === 'fake-agent');
  assert.ok(session, 'its usage appears under its public id');
  assert.equal(session.total, 180, 'Spans: 100+20 and 50+10');
  assert.equal(session.calls, 2);
  assert.deepEqual(Object.keys(session.skills), ['tdd'], 'a skill derived from its Tool Event');
  assert.equal(session.search?.read_full, 1, 'a read derived from its Tool Event');
  const source = data.sources.find((x) => x.kind === 'fakeagent');
  assert.deepEqual([source?.id, source?.colour, source?.note.startsWith('One JSON line'), source?.files, source?.present], ['fake-agent', 'var(--teal)', true, 1, true]);
});

test('removing an adapter drops the Agent from the dashboard and keeps its archive', async (t) => {
  const { store, env } = world(t);
  await cycle(store, env);
  projections(store)();
  assert.ok(build(store, 7, now).sessions.some((s) => s.agent === 'fake-agent'));
  const archived = () => Number(store.db.prepare("SELECT count(*) AS n FROM versions v JOIN sources s ON s.id=v.source WHERE s.kind='fakeagent'").get()!.n);
  const before = archived();
  assert.ok(before > 0);
  for (const list of [ADAPTERS, SOURCES]) list.splice(list.indexOf(fake), 1);
  // A rebuild without the adapter: the old projection version is gone, the archive is not.
  store.db.exec('DELETE FROM dashboard_sessions; DELETE FROM dashboard_cursor; DELETE FROM dashboard_jobs; DELETE FROM dashboard_files');
  projections(store)();
  const data = build(store, 7, now);
  assert.equal(data.sessions.some((s) => s.agent === 'fake-agent'), false, 'its sessions are not projected');
  assert.equal(data.sources.some((x) => x.kind === 'fakeagent'), false, 'its source is not listed');
  assert.equal(archived(), before, 'the archive keeps its rows');
  // Registering it again rebuilds the history from the archive.
  ADAPTERS.push(fake);
  SOURCES.push(fake);
  store.db.exec('DELETE FROM dashboard_sessions; DELETE FROM dashboard_cursor; DELETE FROM dashboard_jobs; DELETE FROM dashboard_files');
  projections(store)();
  assert.equal(build(store, 7, now).sessions.find((s) => s.agent === 'fake-agent')?.total, 180);
});
