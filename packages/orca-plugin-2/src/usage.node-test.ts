import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PARSER_VERSION, projections } from '../../orca-plugin/ledger/derived.ts';
import { Store } from '../../orca-plugin/ledger/store.ts';
import { readHandoffs } from './handoffs.ts';
import { readUsage } from './usage.ts';

const at = (day: number, hour = 0) => new Date(2026, 0, day, hour).getTime() / 1000;
const call = (ts: number, fresh: number) => ({
  ts,
  model: 'test',
  effort: null,
  tokens: { fresh, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 },
  key: null,
  kind: 'call',
});

test('the monitor groups usage by date and looks up the selected Run’s recorded handoffs', () => {
  const home = mkdtempSync(join(tmpdir(), 'monitor-ledger-'));
  const original = process.env['AGENT_LEDGER_HOME'];
  process.env['AGENT_LEDGER_HOME'] = home;
  const usage = (start: string, end: string) => readUsage({ start, end });
  try {
    assert.deepEqual(usage('2026-01-02', '2026-01-02'), { available: false, projects: [] });
    const store = new Store(home);
    try {
      const runSource = store.source('orca', JSON.stringify(['run-list', '--page', '0']));
      const runs = [{ id: 'demo', objective: 'Task title', created_at: new Date(at(1) * 1000).toISOString() }];
      store.record(runSource, 1, 'result', Buffer.from(JSON.stringify({ runs })));
      const records = [
        [['task-list', '--run', 'demo'], { tasks: [{ id: 't1', title: 'builder: Implement' }] }],
        [['gate-list', '--run', 'demo'], { gates: [] }],
        [['worker-list', '--run', 'demo'], { workers: [{ dispatchId: 'd1', taskId: 't1' }] }],
        [['worker-show', '--dispatch', 'd1'], { dispatch: { taskId: 't1', dispatchedAt: new Date(at(1) * 1000).toISOString() } }],
        [
          ['inbox', '--run', 'demo'],
          {
            messages: [
              { id: 'm1', from_handle: 'dispatch:d1', to_handle: 'run:demo', subject: 'Report ready', created_at: new Date(at(2) * 1000).toISOString() },
            ],
          },
        ],
      ];
      for (const [args, result] of records) {
        const source = store.source('orca', JSON.stringify(args));
        store.record(source, 1, 'result', Buffer.from(JSON.stringify(result)));
      }
      projections(store)();
      const source = store.source('codex', '/fixture');
      const insert = store.db.prepare('INSERT INTO dashboard_sessions VALUES(?,?,?,?,?)');
      const run = { runs: [['demo', at(1)]], spans: [call(at(1), 80), call(at(2), 11), call(at(3), 70)] };
      const sessions = [run, { ...run, spans: [call(at(2, 23), 23)] }, { runs: [], spans: [call(at(2), 5)] }];
      for (const [index, session] of sessions.entries()) {
        const id = String(index);
        const row = {
          id,
          agent: 'codex',
          skills: [],
          tasks: [],
          cwd: null,
          branch: null,
          start: null,
          end: null,
          originator: null,
          subagent: false,
          preview: '',
          role_line: null,
          discussion: null,
          ...session,
        };
        insert.run(PARSER_VERSION, source, 1, id, JSON.stringify(row));
      }
    } finally {
      store.db.close();
    }
    const result = usage('2026-01-02', '2026-01-02');
    assert.equal(result.available, true);
    assert.deepEqual(
      result.projects.map(({ tokens, tasks }) => ({ tokens, tasks: tasks.map(({ title, tokens, sessions }) => [title, tokens, sessions]) })),
      [
        {
          tokens: 39,
          tasks: [
            ['Task title', 34, 2],
            ['Phiên lẻ · Không rõ thư mục', 5, 1],
          ],
        },
      ],
    );
    assert.deepEqual(usage('2026-01-04', '2026-01-04'), { available: true, projects: [] });
    assert.throws(() => usage('2026-02-30', '2026-03-01'));
    assert.throws(() => usage('2026-01-03', '2026-01-02'));
    const flow = readHandoffs({ runId: 'demo' });
    assert.equal(flow?.title, 'Task title');
    assert.deepEqual(flow.blocks, [{ title: 'builder: Implement', role: 'builder', start: at(1), end: null, kind: 'worker' }]);
    assert.deepEqual(
      flow.events.map(({ role, toRole, from, to }) => [role, toRole, from, to]),
      [
        ['orchestrator', 'builder', 'Orchestrator', 'builder: Implement'],
        ['builder', 'orchestrator', 'builder: Implement', 'Orchestrator'],
      ],
    );
    assert.equal(readHandoffs({ runId: 'unknown' }), null);
  } finally {
    if (original === undefined) {
      delete process.env['AGENT_LEDGER_HOME'];
    } else {
      process.env['AGENT_LEDGER_HOME'] = original;
    }
    rmSync(home, { recursive: true, force: true });
  }
});
