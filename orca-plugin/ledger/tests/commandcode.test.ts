import './team-env.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseFile } from '../registry.ts';
import { Store } from '../store.ts';
import { projections } from '../derived.ts';
import { files, ingestFile } from '../files.ts';
import { build } from '../dashboard.ts';
const ccSession = 'cc-session';
const repoTeam = '/repo/team';

const at = (n: number) => `2026-11-30T05:00:${String(n).padStart(2, '0')}.000Z`;
const header = { type: 'session', version: 3, id: ccSession, timestamp: at(0), cwd: repoTeam };
const user = (n: number, text = 'Do the thing') => ({
  type: 'message',
  id: 'u' + String(n),
  parentId: null,
  timestamp: at(n),
  message: { role: 'user', content: [{ type: 'text', text }] },
});
const assistant = (id: string, n: number, usage: object | undefined, content: object[] = []) => ({
  type: 'message',
  id,
  parentId: 'u' + String(n),
  timestamp: at(n),
  message: { role: 'assistant', content },
  ...(usage ? { usage, model: 'deepseek/deepseek-v4.1-flash' } : {}),
});
const usage = (input: number, cacheRead: number, cacheWrite: number, output: number) => ({
  inputTokens: input,
  cacheReadTokens: cacheRead,
  cacheWriteTokens: cacheWrite,
  outputTokens: output,
});
const text = (rows: unknown[]) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';

void test('Command Code counts one call per assistant message, input minus cache, and reads tasks, roles and skills', () => {
  const rows = [
    header,
    user(1, 'role: builder\nYour task ID is: task_abc'),
    assistant('a1', 2, usage(100, 40, 5, 10), [
      { type: 'thinking', thinking: 'plan' },
      { type: 'text', text: 'working' },
      { type: 'tool_use', id: 'call_1', name: 'activate_skill', input: { name: 'tdd' } },
      { type: 'tool_use', id: 'call_2', name: 'read_file', input: { file_path: '/x/.agents/skills/team-reviewer/SKILL.md' } },
    ]),
    { type: 'compaction', id: 'c1', parentId: 'u1', timestamp: at(3), summary: 'compacted' },
    assistant('a2', 4, usage(120, 100, 0, 20)),
    assistant('a2', 4, usage(120, 100, 0, 20)),
  ];
  const s = parseFile('commandcode', '/projects/x/cc-session.jsonl', text(rows));
  assert.equal(s.agent, 'command-code', 'the id Orca launches and labels');
  assert.equal(s.id, ccSession);
  assert.equal(s.cwd, repoTeam);
  assert.equal(s.start, Date.parse(at(1)) / 1000);
  assert.equal(s.spans.length, 2, 'one per distinct assistant message id');
  assert.deepEqual(
    { model: s.spans[0].model, effort: s.spans[0].effort, tokens: s.spans[0].tokens },
    { model: 'deepseek/deepseek-v4.1-flash', effort: null, tokens: { fresh: 60, cacheRead: 40, cacheWrite: 5, output: 10, reasoning: 0 } },
  );
  assert.equal(s.spans[0].key, 'cc-session:a1', 'the call id is scoped to its session');
  assert.equal(
    s.spans.reduce((n, c) => n + c.tokens.fresh + c.tokens.cacheRead + c.tokens.cacheWrite + c.tokens.output, 0),
    255,
  );
  assert.equal(s.role_line, 'builder');
  assert.deepEqual(
    s.tasks.map((x) => x[0]),
    ['task_abc'],
  );
  assert.deepEqual([...new Set(s.skills.map((x) => x[0]))].sort(), ['tdd', 'team-reviewer']);
  assert.equal(s.preview, 'role: builder Your task ID is: task_abc');
});

void test('Command Code ingest skips checkpoints, archives only transcripts and reaches the dashboard as command-code', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'commandcode-'));
  const store = new Store(join(root, 'ledger'));
  t.after(() => {
    store.db.close();
    rmSync(root, { recursive: true, force: true });
  });
  const folder = join(root, 'commandcode', 'users-nami-repo');
  mkdirSync(folder, { recursive: true });
  const session = join(folder, 'cc-session.jsonl');
  writeFileSync(session, text([header, user(1), assistant('a1', 2, usage(10, 4, 0, 6))]));
  writeFileSync(join(folder, 'cc-session.checkpoints.jsonl'), text([{ id: 'c', messageId: 'a1', turnNumber: 1, createdAt: 0, prompt: 'x', messageCount: 1 }]));
  writeFileSync(join(folder, 'cc-session.meta.json'), JSON.stringify({ title: 'T' }));

  const paths = [...files(join(root, 'commandcode'), 'commandcode', (_, e) => assert.fail(String(e)))];
  assert.deepEqual(paths, [session], 'the transcript only, never its checkpoints or meta');

  const refresh = projections(store);
  ingestFile(store, 'commandcode', session);
  refresh();
  const data = build(store, 7, Date.parse(at(59)) / 1000);
  assert.equal(data.sessions.length, 1);
  const row = data.sessions[0];
  assert.equal(row.agent, 'command-code');
  assert.equal(row.id, ccSession);
  assert.equal(row.cwd, repoTeam);
  assert.deepEqual([row.fin, row.cr, row.cw, row.out, row.total], [6, 4, 0, 6, 16]);
  assert.equal(data.sources.find((s) => s.kind === 'commandcode')?.files, 1);
});
