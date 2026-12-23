import './team-env.ts'; // first: the team root is read when modules load
import { required, object, objects, text as stringValue } from '../json.ts';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import type { AgentAdapter } from '../adapter.ts';
import { cycle } from '../cycle.ts';
import { build } from '../dashboard.ts';
import { projectionStatus, projections } from '../derived.ts';
import { SOURCES } from '../registry.ts';
import { applyTool, finish, json, newSession, span, standardTools, tsOf } from '../session.ts';
import { Store } from '../store.ts';
const fakeAgent = 'fake-agent';
const fakeModel = 'fake-model';

// "Adding an Agent is one adapter plus one registry line": a made-up Agent is registered the way registry.ts does it (by
// adding it to SOURCES) and has to reach the snapshot with no shared module edited.
const now = Date.parse('2026-11-13T12:00:00Z') / 1000;
const stamp = (n: number) => new Date((now - 3600 + n) * 1000).toISOString();
let broken = false;
const fake: AgentAdapter = {
  kind: 'fakeagent',
  id: fakeAgent,
  colour: 'var(--teal)',
  root: '.fake/sessions',
  note: 'One JSON line per turn: input, output and the tools it called (fixture).',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  tools: standardTools,
  parse(path, text) {
    if (broken) {
      throw Error('fixture parser failure');
    }
    const s = newSession(fakeAgent, required(path.split('/').at(-1)).replace(/\.jsonl$/, ''));
    for (const line of text.split('\n')) {
      const d = object(json(line));
      const ts = tsOf(stringValue(d.at));
      s.start ??= ts;
      s.end = ts;
      s.spans.push(
        span(
          ts,
          stringValue(d.model),
          null,
          { fresh: Number(d.in), cacheRead: 0, cacheWrite: 0, output: Number(d.out), reasoning: 0 },
          stringValue(d.id),
          'call',
        ),
      );
      for (const t of objects(d.tools)) {
        applyTool(s, standardTools(stringValue(t.name), t.args), ts);
      }
    }
    return finish(s, 'fixture prompt');
  },
};

function world(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'contract-'));
  const store = new Store(join(root, 'ledger'));
  const env: NodeJS.ProcessEnv = { AGENT_LEDGER_ORCA: join(root, 'no-orca') };
  for (const { kind } of SOURCES) {
    env['AGENT_LEDGER_' + kind.toUpperCase()] = join(root, 'empty', kind);
  }
  SOURCES.push(fake);
  t.after(() => {
    if (SOURCES.includes(fake)) {
      SOURCES.splice(SOURCES.indexOf(fake), 1);
    }
    store.db.close();
    rmSync(root, { recursive: true });
  });
  const dir = join(root, 'fake');
  mkdirSync(dir);
  env.AGENT_LEDGER_FAKEAGENT = dir;
  const turns = [
    {
      id: 't1',
      at: stamp(1),
      model: fakeModel,
      in: 100,
      out: 20,
      tools: [
        { name: 'activate_skill', args: { name: 'tdd' } },
        { name: 'Read', args: { path: 'a.ts' } },
      ],
    },
    { id: 't2', at: stamp(2), model: fakeModel, in: 50, out: 10 },
  ];
  writeFileSync(join(dir, 's1.jsonl'), turns.map((x) => JSON.stringify(x)).join('\n') + '\n');
  return { root, store, env };
}

void test('a registered fake Agent flows from its files into the snapshot without editing a shared module', async (t) => {
  const { store, env } = world(t);
  await cycle(store, env);
  projections(store)();
  const data = build(store, 7, now);
  const session = data.sessions.find((s) => s.agent === fakeAgent);
  assert.ok(session, 'its usage appears under its public id');
  assert.equal(session.total, 180, 'Spans: 100+20 and 50+10');
  assert.equal(session.calls, 2);
  assert.deepEqual(Object.keys(session.skills), ['tdd'], 'a skill derived from its Tool Event');
  assert.equal(session.search.read_full, 1, 'a read derived from its Tool Event');
  const source = data.sources.find((x) => x.kind === 'fakeagent');
  assert.deepEqual(
    [source?.id, source?.colour, source?.note.startsWith('One JSON line'), source?.files, source?.present],
    [fakeAgent, 'var(--teal)', true, 1, true],
  );
});

void test('removing an adapter drops the Agent from the dashboard and keeps its archive', async (t) => {
  const { store, env } = world(t);
  await cycle(store, env);
  projections(store)();
  assert.ok(build(store, 7, now).sessions.some((s) => s.agent === fakeAgent));
  const archived = () =>
    Number(required(store.db.prepare("SELECT count(*) AS n FROM versions v JOIN sources s ON s.id=v.source WHERE s.kind='fakeagent'").get()).n);
  const before = archived();
  assert.ok(before > 0);
  // A restart without the adapter (a new projection pass over the same ledger, nothing reset by hand).
  SOURCES.splice(SOURCES.indexOf(fake), 1);
  projections(store)();
  const data = build(store, 7, now);
  assert.equal(
    data.sessions.some((s) => s.agent === fakeAgent),
    false,
    'its sessions are not shown',
  );
  assert.equal(
    data.sources.some((x) => x.kind === 'fakeagent'),
    false,
    'its source is not listed',
  );
  assert.equal(archived(), before, 'the archive keeps its rows');
  // Registering it again rebuilds its history from the archive.
  SOURCES.push(fake);
  projections(store)();
  assert.equal(build(store, 7, now).sessions.find((s) => s.agent === fakeAgent)?.total, 180);
});

void test('a read or search Tool Event alone is counted, without any command event', () => {
  const s = newSession(fakeAgent, 'events');
  applyTool(s, [{ kind: 'read', name: 'Read', path: 'a.ts', partial: false }], 1);
  applyTool(s, [{ kind: 'read', name: 'Read', path: 'a.ts', partial: true }], 2);
  applyTool(s, [{ kind: 'search', mode: 'grep' }], 3);
  applyTool(s, [{ kind: 'search', mode: 'gortex' }], 4);
  applyTool(s, [{ kind: 'skill', name: 'tdd' }], 5);
  assert.deepEqual(s.search, [
    ['read_full', 1],
    ['read_part', 2],
    ['grep', 3],
    ['gortex', 4],
  ]);
  assert.equal(s.tool_count, 4, 'skills alone are not tool calls');
  assert.deepEqual(s.skills, [['tdd', 5]]);
});

void test('Gortex lookups count as gortex under every Agent naming; its reads are reads and its edits are neither', () => {
  const kinds = (name: string, args: unknown = {}) => {
    const s = newSession(fakeAgent, 'gortex');
    applyTool(s, standardTools(name, args), 1);
    return (s.search ?? []).map((e) => e[0]);
  };
  for (const name of ['mcp__gortex__explore', 'mcp__plugin_gortex_gortex__search', 'gortex_relations', 'mcp_gortex_trace']) {
    assert.deepEqual(kinds(name), ['gortex'], name);
  }
  assert.deepEqual(kinds('mcp__gortex__read', { target: { file: 'a.ts' } }), ['read_part']);
  assert.deepEqual(kinds('mcp__gortex__edit'), []);
  assert.deepEqual(kinds('Bash', { command: 'gortex explore "parse session"' }), ['gortex']);
  assert.deepEqual(kinds('Bash', { command: 'gortex call search --arg query=x' }), ['gortex']);
  assert.deepEqual(kinds('Bash', { command: 'gortex daemon status' }), []);
});

void test('re-registering an Agent replays its archive in bounded jobs and clears the errors of a removed one', async (t) => {
  const { root, store, env } = world(t);
  writeFileSync(join(required(env.AGENT_LEDGER_FAKEAGENT), 's2.jsonl'), JSON.stringify({ id: 'u1', at: stamp(3), model: fakeModel, in: 1, out: 1 }) + '\n');
  t.after(() => {
    broken = false;
  });
  await cycle(store, env);
  // The fake's parser fails: its sources record projection errors.
  broken = true;
  projections(store)();
  assert.ok(projectionStatus(store).errors > 0);
  // Removing the adapter takes its errors away with its rows.
  SOURCES.splice(SOURCES.indexOf(fake), 1);
  projections(store)();
  assert.equal(projectionStatus(store).errors, 0);
  // Adding it back with a working parser: one source per step (bounded), then no errors are left.
  broken = false;
  SOURCES.push(fake);
  const refresh = projections(store);
  assert.deepEqual(refresh.step().pending, true, 'the first of two sources, not both in one transaction');
  assert.deepEqual(refresh.step().pending, false);
  assert.equal(projectionStatus(store).errors, 0);
  assert.equal(build(store, 7, now).sessions.filter((x) => x.agent === fakeAgent).length, 2);
  assert.ok(root);
});
