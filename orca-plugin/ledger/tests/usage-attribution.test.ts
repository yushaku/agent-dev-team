import './team-env.ts'; // first: the team root is read when modules load, and one process may run every test file
import { env as processEnv } from '../config.ts';
import { required } from '../json.ts';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from '../dashboard.ts';
import { summary } from '../insights.ts';
import { parseFile } from '../registry.ts';
import { PARSER_VERSION, projections } from '../derived.ts';
import { Store } from '../store.ts';
const testModel = 'test-model';

// Contracts of the removed Python test_usage.py (token attribution across dispatches and Runs), on temporary
// ledgers: archived Orca CLI answers for Runs, tasks and dispatches, and parsed sessions stored the way the
// projection leaves them. `now` is fixed, so every figure is exact.
const now = Date.parse('2026-11-13T12:00:00Z') / 1000;
const iso = (ts: number) => new Date(ts * 1000).toISOString();
const worktree = '/repo/worktree';
const span = (ts: number, fresh: number, model = testModel, kind = 'call') => ({
  ts,
  model,
  effort: 'medium',
  tokens: { fresh, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 },
  key: null,
  kind,
});

type Task = { id: string; run: string; title?: string; role?: string; routing?: Record<string, unknown>[] };
type Dispatch = { id: string; task: string; from: number; to?: number; wt?: string; agent?: string };

function world(t: import('node:test').TestContext, spec: { runs: string[]; tasks?: Task[]; dispatches?: Dispatch[] }) {
  const home = mkdtempSync(join(tmpdir(), 'usage-attribution-'));
  const store = new Store(home);
  t.after(() => {
    store.db.close();
    rmSync(home, { recursive: true, force: true });
  });
  const put = (cmd: string, args: string[], data: unknown) =>
    store.record(store.source('orca', JSON.stringify([cmd, ...args])), 1, 'result', Buffer.from(JSON.stringify(data)));
  const tasks = spec.tasks ?? [],
    dispatches = spec.dispatches ?? [];
  put('run-list', ['--page', '0'], { runs: spec.runs.map((id) => ({ id, created_at: iso(now - 500), objective: id })) });
  for (const run of spec.runs) {
    const mine = tasks.filter((task) => task.run === run);
    put('task-list', ['--run', run], {
      tasks: mine.map((task) => ({
        id: task.id,
        task_title: task.title ?? 'builder: build',
        status: 'in_progress',
        created_at: iso(now - 400),
        spec: [task.role ? 'Role: ' + task.role : '', ...(task.routing ?? []).map((r) => 'Routing: ' + JSON.stringify(r))].join('\n'),
      })),
    });
    put('worker-list', ['--run', run], {
      workers: dispatches
        .filter((d) => mine.some((task) => task.id === d.task))
        .map((d) => ({ dispatchId: d.id, taskId: d.task, agentTerminalHandle: 'term-' + d.id })),
    });
    put('gate-list', ['--run', run], { gates: [] });
    put('inbox', ['--run', run], { messages: [] });
  }
  for (const d of dispatches) {
    put('worker-show', ['--dispatch', d.id], {
      dispatch: { taskId: d.task, dispatchedAt: iso(d.from), ...(d.to ? { completedAt: iso(d.to) } : {}), status: d.to ? 'completed' : 'running' },
      worker: { worktreeId: 'root::' + (d.wt ?? worktree), startOptions: { launch: { effective: { agent: d.agent ?? 'codex' } } } },
    });
  }
  projections(store)();
  const source = store.source('codex', '/archive/session');
  const session = (calls: [number, number][], options: Record<string, unknown> = {}) => {
    // `aggregate: true` makes the Spans whole-session totals (the Span kind), as a Hermes session has.
    const { aggregate, ...extra } = options;
    const id = typeof extra.id === 'string' ? extra.id : 'session';
    const row = {
      agent: 'codex',
      id,
      cwd: worktree,
      branch: null,
      start: calls[0][0],
      end: required(calls.at(-1))[0],
      originator: null,
      skills: [],
      tasks: [],
      runs: [],
      subagent: false,
      dispatcher: false,
      hooks: {},
      preview: '',
      role_line: null,
      discussion: null,
      spans: calls.map(([ts, tokens]) => span(ts, tokens, testModel, aggregate ? 'aggregate' : 'call')),
      ...extra,
    };
    store.db.prepare('INSERT OR REPLACE INTO dashboard_sessions VALUES(?,?,?,?,?)').run(PARSER_VERSION, source, 1, id, JSON.stringify(row));
  };
  return { store, session, data: (days = 7) => build(store, days, now) };
}
const run = (data: ReturnType<typeof build>, id: string) => required(data.orca.runs.find((r) => r.id === id));

void test('a reused session splits its tokens between tasks and Runs and keeps the unassigned ones', (t) => {
  const base = now - 100;
  const w = world(t, {
    runs: ['run_a', 'run_b'],
    tasks: [
      { id: 'a', run: 'run_a' },
      { id: 'b', run: 'run_b' },
    ],
  });
  w.session(
    [
      [base, 10],
      [base + 10, 20],
      [base + 20, 30],
      [base + 30, 40],
    ],
    {
      tasks: [
        ['a', base + 10],
        ['b', base + 20],
        ['a', base + 30],
      ],
      skills: [
        ['tdd', base + 10],
        ['ponytail', base + 20],
      ],
    },
  );
  const data = w.data();
  assert.equal(data.attribution.assigned, 90);
  assert.equal(data.attribution.unassigned, 10, "the call before the first task is nobody's");
  assert.equal(
    data.sessions.reduce((n, s) => n + s.total, 0),
    100,
  );
  assert.equal(run(data, 'run_a').tokens.codex, 60);
  assert.equal(run(data, 'run_b').tokens.codex, 30);
  assert.ok(!('prices' in data));
  assert.ok(!('cost' in data.sessions[0]));
  assert.equal(
    data.sessions.reduce((n, s) => n + Object.values(s.skills).reduce((m, v) => m + v[0], 0), 0),
    2,
  );
});

void test('an orchestrator session is attributed by the Run in its commands, not by its worktree', (t) => {
  const base = now - 100;
  const w = world(t, { runs: ['run_a', 'run_b'] });
  w.session(
    [
      [base, 10],
      [base + 10, 20],
      [base + 20, 30],
    ],
    {
      runs: [
        ['run_a', base + 10],
        ['run_b', base + 20],
      ],
      dispatcher: true,
    },
  );
  const data = w.data();
  assert.equal(data.attribution.unassigned, 10);
  assert.deepEqual(
    data.orca.runs.map((r) => r.orchestrator_tokens),
    [20, 30],
  );
  assert.deepEqual(
    data.orca.runs.map((r) => r.orchestrator_activity),
    [[{ agent: 'codex', start: base + 10, end: base + 10, tokens: 20 }], [{ agent: 'codex', start: base + 20, end: base + 20, tokens: 30 }]],
  );
  assert.deepEqual(new Set(data.sessions.map((s) => s.role)), new Set(['orchestrator']));
});

void test('ambiguous dispatch windows and a multi-Run aggregate stay unassigned; one window is inferred', (t) => {
  const base = now - 100;
  const ambiguous = world(t, {
    runs: ['run_a'],
    tasks: [
      { id: 'a', run: 'run_a' },
      { id: 'b', run: 'run_a' },
    ],
    dispatches: [
      { id: 'd1', task: 'a', from: base - 5, to: base + 5 },
      { id: 'd2', task: 'b', from: base - 5, to: base + 5 },
    ],
  });
  ambiguous.session([[base, 10]]);
  assert.equal(ambiguous.data().attribution.unassigned, 10, 'two tasks in the same window on one worktree: nobody');
  assert.equal(ambiguous.data().attribution.inferred, 0);

  const aggregate = world(t, { runs: ['run_a', 'run_b'] });
  aggregate.session([[base, 10]], {
    aggregate: true,
    dispatcher: true,
    runs: [
      ['run_a', base],
      ['run_b', base + 1],
    ],
  });
  assert.equal(aggregate.data().attribution.unassigned, 10, 'an aggregate that spans two Runs cannot be split');

  const single = world(t, { runs: ['run_a'], tasks: [{ id: 'a', run: 'run_a' }], dispatches: [{ id: 'd1', task: 'a', from: base - 5, to: base + 5 }] });
  single.session([[base, 10]]);
  const data = single.data();
  assert.equal(data.attribution.assigned, 10);
  assert.equal(data.attribution.inferred, 10, 'one dispatch window is an inference and is counted as one');
  assert.equal(data.sessions[0].attribution, 'dispatch_window');
});

void test('rerouting the same task keeps the selection of each dispatch', (t) => {
  const base = now - 100;
  const record = (tier: string, catalog: string, dispatch: string) => ({ tier, catalog, agent: 'codex', model: testModel, effort: 'medium', dispatch });
  const routing = [record('fast', 'quick', 'd1'), record('work', 'code', 'd2')];
  const dispatches = [
    { id: 'd1', task: 'a', from: base - 50, to: base - 20 },
    { id: 'd2', task: 'a', from: base - 10, to: base + 5 },
  ];
  const task = { id: 'a', run: 'run_a', routing };
  const w = world(t, { runs: ['run_a'], tasks: [task], dispatches });
  w.session(
    [
      [base - 40, 10],
      [base - 15, 7],
      [base - 5, 20],
    ],
    { tasks: [['a', base - 50]] },
  );
  const by = Object.fromEntries(w.data().sessions.map((s) => [s.routing?.catalog ?? 'none', s.total]));
  assert.deepEqual(by, { quick: 10, none: 7, code: 20 }, 'a call between the two dispatch windows has no selection');

  const other = world(t, { runs: ['run_a'], tasks: [task], dispatches });
  other.session([[base - 5, 20]], { agent: 'claude', tasks: [['a', base - 50]] });
  assert.equal(other.data().sessions[0].routing, null, "another agent than the dispatch's is never matched");

  const overlapping = world(t, { runs: ['run_a'], tasks: [task], dispatches: [dispatches[0], { ...dispatches[1], from: base - 30 }] });
  overlapping.session([[base - 25, 20]], { tasks: [['a', base - 50]] });
  assert.equal(overlapping.data().sessions[0].routing, null, 'two windows that cover the call are ambiguous');
});

void test('a session carries the routing resolved for its task, except an aggregate session', (t) => {
  const base = now - 100;
  const routing = { tier: 'work', catalog: 'my-code', agent: 'codex', model: testModel, effort: 'medium', dispatch: 'd1' };
  const spec = { runs: ['run_a'], tasks: [{ id: 'a', run: 'run_a', routing: [routing] }], dispatches: [{ id: 'd1', task: 'a', from: base - 1, to: base + 1 }] };
  const plain = world(t, spec);
  plain.session([[base, 10]], { tasks: [['a', base]] });
  assert.deepEqual(plain.data().sessions[0].routing, routing);
  const aggregate = world(t, spec);
  aggregate.session([[base, 10]], { tasks: [['a', base]], aggregate: true });
  assert.equal(aggregate.data().sessions[0].routing, null);
});

void test("a Run's lifetime tokens and its window tokens are different figures", (t) => {
  const base = now - 10;
  const w = world(t, { runs: ['run_a'], tasks: [{ id: 'a', run: 'run_a' }] });
  w.session(
    [
      [base - 10 * 86400, 40],
      [base, 10],
    ],
    { tasks: [['a', base - 11 * 86400]] },
  );
  const data = w.data(7);
  assert.equal(data.attribution.total, 10, 'only the window counts toward the attribution totals');
  assert.equal(run(data, 'run_a').tokens.codex, 50, 'lifetime');
  assert.equal(run(data, 'run_a').window_tokens.codex, 10, 'window');
});

void test('role defaults do not depend on a model registry', (t) => {
  const w = world(t, { runs: [] });
  const config = w.data().roles_cfg as { tiers: object; roles: Record<string, { tier: string; agent: string | null }> };
  assert.deepEqual(config.tiers, {});
  assert.equal(config.roles.reviewer.tier, 'top');
  assert.equal(config.roles.builder.tier, 'work');
  assert.equal(config.roles.builder.agent ?? null, null);
});

void test('worker request roles survive coordinator skill reads and Task Role overrides its title', (t) => {
  const w = world(t, { runs: ['run_a'], tasks: [{ id: 'review', run: 'run_a', title: 'builder: old title', role: 'reviewer' }] });
  w.session([[now - 30, 10]], { id: 'builder', preview: 'Fix the assigned implementation', skills: [['orchestrator', now - 30]] });
  w.session([[now - 20, 20]], { id: 'designer', preview: '$design-taste-frontend enhance UI' });
  w.session([[now - 10, 30]], { id: 'reviewer', tasks: [['review', now - 10]], preview: 'Build something', skills: [['orchestrator', now - 10]] });
  const sessions = w.data().sessions;
  assert.equal(sessions.find((s) => s.session_id === 'builder')?.role, 'builder');
  assert.equal(sessions.find((s) => s.session_id === 'builder')?.role_src, 'prompt');
  assert.equal(sessions.find((s) => s.session_id === 'designer')?.role, 'designer');
  assert.equal(sessions.find((s) => s.session_id === 'reviewer')?.role, 'reviewer');
  assert.equal(sessions.find((s) => s.session_id === 'reviewer')?.role_src, 'orca');
  assert.equal(
    sessions.reduce((n, s) => n + s.total, 0),
    60,
  );
});

const guardianMeta = (source: unknown) =>
  JSON.stringify({ type: 'session_meta', timestamp: '2026-11-13T00:00:00Z', payload: { id: 'codex-x', cwd: '/repo', source } }) + '\n';

void test('a Codex session whose source marks it as the guardian is auxiliary; other sources are not', () => {
  assert.equal(parseFile('codex', '/x/guard.jsonl', guardianMeta({ subagent: { other: 'guardian' } })).auxiliary, true);
  assert.notEqual(parseFile('codex', '/x/a.jsonl', guardianMeta({ subagent: { other: 'something-else' } })).auxiliary, true);
  assert.notEqual(parseFile('codex', '/x/b.jsonl', guardianMeta('cli')).auxiliary, true);
  assert.notEqual(parseFile('codex', '/x/c.jsonl', guardianMeta(undefined)).auxiliary, true);
});

void test('only a genuinely mismatched worker raises the routing alert; the guardian row keeps its tokens in Run usage', (t) => {
  const base = now - 100;
  const routing = { tier: 'work', catalog: 'my-code', agent: 'codex', model: testModel, effort: 'medium', dispatch: 'd1' };
  const spec = { runs: ['run_a'], tasks: [{ id: 'a', run: 'run_a', routing: [routing] }], dispatches: [{ id: 'd1', task: 'a', from: base - 1, to: base + 1 }] };
  const call = (tokens: number, model: string) => span(base, tokens, model);
  const alerts = (w: Awaited<ReturnType<typeof world>>) => summary(w.data(), new URLSearchParams()).issues.filter((i) => i.id.startsWith('routing:'));

  const both = world(t, spec);
  both.session([[base, 10]], { id: 'guardian', tasks: [['a', base]], auxiliary: true, spans: [call(25, 'codex-auto-review')] });
  both.session([[base, 10]], { id: 'worker', tasks: [['a', base]], spans: [call(10, 'other-model')] });
  const issues = alerts(both);
  assert.equal(issues.length, 1, 'the real mismatch raises one alert');
  assert.match(issues[0].evidence, /worker/);
  assert.doesNotMatch(issues[0].evidence, /guardian/);
  assert.match(issues[0].evidence, /1 phiên/);
  assert.equal(run(both.data(), 'run_a').tokens.codex, 35, 'guardian tokens stay in the Run totals');
  const g = required(both.data().sessions.find((s) => s.id === 'guardian'));
  assert.equal(g.total, 25);
  assert.equal(g.routing, null, 'an auxiliary session is not compared with the dispatch routing');

  const alone = world(t, spec);
  alone.session([[base, 10]], { id: 'guardian', tasks: [['a', base]], auxiliary: true, spans: [call(25, 'codex-auto-review')] });
  alone.session([[base, 10]], { id: 'worker', tasks: [['a', base]], spans: [call(10, testModel)] });
  assert.deepEqual(alerts(alone), [], 'a guardian alone raises nothing');
});

void test('the rg-instead-of-gortex alert gives the counts, and says "indexed" only with index evidence', (t) => {
  const base = now - 100;
  const spec = { runs: ['run_a'], tasks: [{ id: 'a', run: 'run_a', role: 'builder' }], dispatches: [{ id: 'd1', task: 'a', from: base - 1, to: base + 1 }] };
  const alert = (kinds: string[]) => {
    const w = world(t, spec);
    w.session([[base, 10]], { tasks: [['a', base]], search: kinds.map((k) => [k, base]) });
    return summary(w.data(), new URLSearchParams()).issues.find((i) => i.id.startsWith('symbol-rg:'));
  };
  const withIndex = alert(['rg_symbol', 'rg_symbol', 'rg_symbol', 'rg_symbol_indexed', 'rg_symbol_indexed', 'rg_symbol_indexed']);
  assert.ok(withIndex, 'raised');
  assert.match(withIndex.evidence, /3 lần/);
  assert.match(withIndex.evidence, /Gortex đã track repo/);
  assert.match(withIndex.evidence, /gortex 0 lần/);
  const without = alert(['rg_symbol', 'rg_symbol', 'rg_symbol']);
  assert.ok(without, 'the observed count still raises the alert');
  assert.match(without.evidence, /3 lần/);
  assert.match(without.evidence, /chưa rõ/);
  assert.doesNotMatch(without.evidence, /đã track/);
  const some = alert(['rg_symbol', 'rg_symbol', 'rg_symbol', 'rg_symbol_indexed']);
  assert.doesNotMatch(required(some).evidence, /Gortex đã track repo/, 'a partial index does not support the strong claim');
  assert.match(required(some).evidence, /1\/3/);
});

void test('a symbol-shaped rg search is counted; it is marked indexed only when Gortex tracks the worktree it searched', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'symbol-index-')));
  const home = processEnv.HOME;
  processEnv.HOME = root; // Gortex's global config is read from the home directory
  t.after(() => {
    processEnv.HOME = home;
    rmSync(root, { recursive: true, force: true });
  });
  const repo = (name: string) => {
    const dir = join(root, name);
    mkdirSync(join(dir, '.git'), { recursive: true });
    return dir;
  };
  const indexed = repo('indexed'),
    plain = repo('plain');
  const linked = (name: string, main: string) => {
    const dir = join(root, name);
    mkdirSync(dir);
    writeFileSync(join(dir, '.git'), 'gitdir: ' + join(main, '.git', 'worktrees', name) + '\n');
    return dir;
  };
  mkdirSync(join(root, '.gortex'));
  writeFileSync(join(root, '.gortex', 'config.yaml'), 'exclude: []\nrepos:\n    - path: ' + indexed + '\n');
  const nested = join(indexed, 'packages', 'nested'); // its own repository inside an indexed one
  mkdirSync(join(nested, '.git'), { recursive: true });
  const sub = join(indexed, 'src');
  mkdirSync(sub);
  const parse = (cwd: string | null, args: Record<string, unknown>) => {
    const text =
      [
        JSON.stringify({ type: 'session_meta', timestamp: '2026-11-13T00:00:00Z', payload: { id: 'x', ...(cwd ? { cwd } : {}) } }),
        JSON.stringify({
          type: 'response_item',
          timestamp: '2026-11-13T00:00:01Z',
          payload: { type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd: 'rg handleRequest src', ...args }) },
        }),
      ].join('\n') + '\n';
    return (parseFile('codex', '/x/s.jsonl', text).search ?? [])
      .map((e) => e[0])
      .filter((k) => k.startsWith('rg_symbol'))
      .sort();
  };
  const yes = ['rg_symbol', 'rg_symbol_indexed'],
    no = ['rg_symbol'];
  assert.deepEqual(parse(indexed, {}), yes, 'the session cwd is the indexed worktree');
  assert.deepEqual(parse(sub, {}), yes, 'a subdirectory of the indexed worktree');
  assert.deepEqual(parse(plain, {}), no);
  assert.deepEqual(parse(indexed, { workdir: plain }), no, 'the tool ran in a plain worktree even though the session cwd is indexed');
  assert.deepEqual(parse(plain, { workdir: indexed }), yes, 'an explicit workdir that is indexed');
  assert.deepEqual(parse(indexed, { workdir: 'src' }), yes, 'a relative workdir resolves against the session cwd');
  assert.deepEqual(parse(linked('linked', indexed), {}), yes, 'a linked worktree of a tracked repository');
  assert.deepEqual(parse(linked('linked-plain', plain), {}), no, 'a linked worktree of an untracked repository');
  assert.deepEqual(parse(nested, {}), no, 'an index outside the nested repository is not its worktree index');
  assert.deepEqual(parse(indexed, { workdir: join(root, 'missing') }), no, 'an unresolvable location stays unknown');
  assert.deepEqual(parse(null, { workdir: 'relative' }), no, 'no cwd to resolve a relative workdir against');

  // Pi sessions reach the same tool() path: the index evidence works there, and they are never auxiliary.
  const pi = (cwd: string) => {
    const text =
      [
        { type: 'session', version: 3, id: 'pi-x', cwd, timestamp: '2026-11-13T00:00:00.000Z' },
        {
          id: 'a',
          type: 'message',
          timestamp: '2026-11-13T00:00:01.000Z',
          message: { role: 'assistant', content: [{ type: 'toolCall', id: 'c', name: 'bash', arguments: { command: 'rg handleRequest src' } }] },
        },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n';
    return parseFile('pi', '/x/pi.jsonl', text);
  };
  assert.deepEqual(
    (pi(indexed).search ?? [])
      .map((e) => e[0])
      .filter((k) => k.startsWith('rg_symbol'))
      .sort(),
    yes,
  );
  assert.deepEqual(
    (pi(plain).search ?? []).map((e) => e[0]).filter((k) => k.startsWith('rg_symbol')),
    no,
  );
  assert.notEqual(pi(indexed).auxiliary, true);
});
