import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ledgerHomePath, sessionUsage } from '../src/index.ts';

const call = (key: string | null, model: string, fresh: number, over: object = {}) => ({
  ts: 100,
  model,
  key,
  kind: 'call',
  tokens: { fresh, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 },
  ...over,
});

/** A ledger home holding the projected sessions as `dashboard_sessions` keeps them. */
function ledger(sessions: { id: string; agent?: string; spans: object[]; version?: number }[]): string {
  const home = mkdtempSync(join(tmpdir(), 'ledger-'));
  const db = new DatabaseSync(join(home, 'ledger.sqlite'));
  db.exec('CREATE TABLE dashboard_sessions(version INTEGER,source INTEGER,generation INTEGER,sid TEXT,data TEXT)');
  const insert = db.prepare('INSERT INTO dashboard_sessions VALUES(?,?,0,?,?)');
  sessions.forEach(({ id, agent = 'claude', spans, version = 16 }, source) => {
    insert.run(version, source, id, JSON.stringify({ id, agent, spans }));
  });
  db.close();
  return home;
}

test("a session's tokens and cost, its subagents included and a repeated message counted once", () => {
  const home = ledger([
    {
      id: 's1',
      spans: [
        call('m1', 'claude-sonnet-5-6', 0, {
          tokens: { fresh: 1_000_000, cacheRead: 2_000_000, cacheWrite: 400_000, output: 100_000, reasoning: 60_000 },
        }),
      ],
    },
    { id: 's1:agent-a', spans: [call('m1', 'claude-sonnet-5-6', 999), call('m2', 'claude-opus-5-6', 500_000)] },
    { id: 's10', spans: [call('m3', 'claude-sonnet-5-6', 7)] },
    { id: 's1', agent: 'codex', spans: [call(null, 'gpt-6-luna', 7)] },
  ]);
  assert.deepEqual(sessionUsage(home, { agent: 'claude', sessionId: 's1' }), {
    tokens: { fresh: 1_500_000, cacheRead: 2_000_000, cacheWrite: 400_000, output: 100_000, reasoning: 60_000 },
    // Sonnet 2 + 0.2 + 1 + 1, Opus 0.5M input at 4.
    costUsd: 6.2,
    unpricedModels: [],
  });
});

test('a request over the long-context threshold is priced as long', () => {
  const home = ledger([{ id: 's1', agent: 'codex', spans: [call(null, 'gpt-6.2-sol', 300_000), call(null, 'gpt-6.2-sol', 100_000)] }]);
  assert.equal(sessionUsage(home, { agent: 'codex', sessionId: 's1' })?.costUsd, 1.4);
});

test('a session the ledger does not hold is unknown', () => {
  const home = ledger([{ id: 's1', spans: [] }]);
  for (const sessionId of ['absent', 's1']) {
    assert.equal(sessionUsage(home, { agent: 'claude', sessionId }), undefined);
  }
  assert.equal(sessionUsage(mkdtempSync(join(tmpdir(), 'no-ledger-')), { agent: 'claude', sessionId: 's1' }), undefined);
});

test('a ledger nothing has projected yet is unknown', () => {
  const home = mkdtempSync(join(tmpdir(), 'ledger-'));
  new DatabaseSync(join(home, 'ledger.sqlite')).close();
  assert.equal(sessionUsage(home, { agent: 'claude', sessionId: 's1' }), undefined);
});

test('an unpriced model leaves the cost unknown and keeps the tokens', () => {
  const home = ledger([{ id: 's1', spans: [call('m1', 'claude-sonnet-5-6', 10), call('m2', 'mystery-1', 5)] }]);
  const usage = sessionUsage(home, { agent: 'claude', sessionId: 's1' });
  assert.equal(usage?.tokens.fresh, 15);
  assert.equal(usage.costUsd, undefined);
  assert.deepEqual(usage.unpricedModels, ['mystery-1']);
});

test('a window keeps the calls of one dispatch of a reused session', () => {
  const home = ledger([{ id: 's1', spans: [call('m1', 'claude-sonnet-5-6', 1, { ts: 100 }), call('m2', 'claude-sonnet-5-6', 2, { ts: 200 })] }]);
  const query = { agent: 'claude', sessionId: 's1' };
  assert.equal(sessionUsage(home, { ...query, fromNs: 150_000_000_000n })?.tokens.fresh, 2);
  assert.equal(sessionUsage(home, { ...query, toNs: 200_000_000_000n })?.tokens.fresh, 1);
  assert.equal(sessionUsage(home, { ...query, fromNs: 300_000_000_000n }), undefined);
});

test('a total with no call times cannot be cut by a window, and a long-priced one has no known cost', () => {
  const home = ledger([{ id: 's1', agent: 'hermes', spans: [call(null, 'gpt-6.2-sol', 500_000, { kind: 'aggregate' })] }]);
  const query = { agent: 'hermes', sessionId: 's1' };
  assert.equal(sessionUsage(home, { ...query, fromNs: 0n }), undefined);
  assert.equal(sessionUsage(home, query)?.tokens.fresh, 500_000);
  assert.equal(sessionUsage(home, query)?.costUsd, undefined);
});

test('the newest projection of a session is the one read', () => {
  const home = ledger([
    { id: 's1', version: 15, spans: [call('m1', 'claude-sonnet-5-6', 1)] },
    { id: 's1', version: 16, spans: [call('m1', 'claude-sonnet-5-6', 2)] },
  ]);
  assert.equal(sessionUsage(home, { agent: 'claude', sessionId: 's1' })?.tokens.fresh, 2);
});

test('the ledger home follows AGENT_LEDGER_HOME', () => {
  assert.equal(ledgerHomePath({ AGENT_LEDGER_HOME: '/l' }), '/l');
  assert.equal(ledgerHomePath({ HOME: '/h' }), '/h/.agents/ledger');
});
