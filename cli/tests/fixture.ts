// A scratch repo with one feature and a fake orca, for running the real `bin/team`.
import assert from 'node:assert/strict';
import { execFile, execFileSync, type ExecFileOptions } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { suite, test as nodeTest } from 'node:test';
import { env } from '../config/env.ts';

export const team = join(import.meta.dirname, '../../bin/team');

/** Runs a command to its end without blocking, so tests of one file run side by side. */
export const exec = (bin: string, args: string[], options: ExecFileOptions) =>
  new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
    execFile(bin, args, { ...options, encoding: 'utf8' }, (error, stdout, stderr) => {
      const code = error ? error.code : 0;
      resolve({ status: typeof code === 'number' ? code : null, stdout, stderr });
    });
  });

/** For cases that must run one after another: each sees what the one before left. */
export const each = <T>(items: readonly T[], run: (item: T) => Promise<unknown>) =>
  items.reduce<Promise<unknown>>((before, item) => before.then(() => run(item)), Promise.resolve());

const queued: [string, () => Promise<void>][] = [];

/**
 * `node:test`'s `test`, with the tests of a file run side by side (each takes its own scratch dir). Top-level
 * tests run one at a time, so they are collected into one concurrent suite.
 */
export function test(name: string, run: () => Promise<void>) {
  if (queued.length === 0) {
    queueMicrotask(() => {
      void suite('concurrently', { concurrency: true }, () => {
        for (const [title, body] of queued) {
          void nodeTest(title, body);
        }
      });
    });
  }
  queued.push([name, run]);
}

/** A fake orca, written once per test file: macOS takes 150 ms to start a script it has not run before. */
function fakeOrca(lines: string[]) {
  const file = join(mkdtempSync(join(tmpdir(), 'team-orca-')), 'orca');
  writeFileSync(file, lines.join('\n'), { mode: 0o755 });
  return file;
}

/** The session is bound to run_1 unless a test names another Run; only then is the check logged. */
const BOUND = 'if [ "$1 $2" = "orchestration run-current" ] && [ -z "$FAKE_CURRENT" ]; then echo \'{"ok":true,"result":{"runId":"run_1"}}\'; exit 0; fi';

const gateOrca = fakeOrca([
  '#!/bin/sh',
  BOUND,
  'echo "$*" >>"$MARKER"',
  'sleep "${FAKE_SLEEP:-0}"',
  'n=$(grep -c gate-create "$MARKER")',
  'if [ "$1 $2" = "orchestration task-list" ]; then echo \'{"ok":true,"result":{"tasks":[{"id":"task_1","status":"completed"}]}}\'; exit 0; fi',
  String.raw`printf '{"ok":true,"result":{"gate":{"id":"gate_%s"}}}' "$n"`,
]);

export function scratch() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'team-ts-')));
  const repo = join(root, 'repo');
  const feature = join(repo, '.team/x');
  mkdirSync(feature, { recursive: true });
  const vars = {
    ...env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    TEAM_ORCA_BIN: gateOrca,
    TEAM_FEATURE: '',
    MARKER: join(root, 'called'),
    FAKE_CURRENT: '',
  };
  execFileSync('git', ['init', '-q', '-b', 'main', repo], { env: vars });
  writeFileSync(join(feature, 'run.json'), JSON.stringify({ run: 'run_1', workspace: { path: repo }, tasks: { task_1: {} } }));
  return { repo, feature, vars, state: () => JSON.parse(readFileSync(join(feature, 'run.json'), 'utf8')) as Record<string, unknown> };
}

const runOrca = fakeOrca([
  '#!/bin/sh',
  BOUND,
  'echo "$*" >>"$MARKER"',
  'n=$(grep -c . "$MARKER")',
  'if [ "$1 $2" = "$FAKE_FAIL" ]; then echo \'{"ok":false,"error":{"code":"refused"}}\'; exit 1; fi',
  'if [ "$1 $2" = "$FAKE_EMPTY" ]; then echo \'{"ok":true,"result":{}}\'; exit 0; fi',
  'case "$1 $2" in',
  String.raw`  "orchestration run-current") printf '{"ok":true,"result":{"runId":"%s"}}' "$FAKE_CURRENT";;`,
  String.raw`  "orchestration run-create") echo '{"ok":true,"result":{"runId":"run_1"}}';;`,
  // A commit landing while the Task is being created.
  '  "orchestration task-create") [ -z "$FAKE_COMMIT_IN" ] || (cd "$FAKE_COMMIT_IN" && git commit -qm during --allow-empty)',
  '    while [ $# -gt 0 ]; do [ "$1" = --spec-file ] && cp "$2" "$MARKER.spec"; shift; done',
  '    echo "{\\"id\\":\\"task_$n\\",\\"status\\":\\"ready\\"}" >>"$MARKER.tasks"',
  String.raw`    printf '{"ok":true,"result":{"taskId":"task_%s"}}' "$n";;`,
  '  "orchestration gate-create") sleep "${FAKE_SLEEP:-0}"',
  String.raw`    printf '{"ok":true,"result":{"gate":{"id":"gate_%s"}}}' "$(grep -c gate-create "$MARKER")";;`,
  '  "orchestration worker-start") term=term_$n; while [ $# -gt 0 ]; do [ "$1" = --terminal ] && term=$2; shift; done',
  String.raw`    printf '{"ok":true,"result":{"dispatchId":"ctx_%s","terminal":"%s"}}' "$n" "$term";;`,
  String.raw`  "agent installed") if [ -n "$FAKE_AGENTS" ]; then printf '{"ok":true,"result":{"agents":%s}}' "$FAKE_AGENTS"; else echo '{"ok":true,"result":{"agents":[{"id":"ghost","name":"Ghost"}]}}'; fi;;`,
  '  "worktree rm") if [ -n "$FAKE_DELETE_BRANCH" ]; then git -C "$FAKE_REPO" worktree remove --force "${4#path:}"; git -C "$FAKE_REPO" branch -qD "$FAKE_DELETE_BRANCH"; fi',
  '    [ -z "$FAKE_LOCK_REF" ] || chmod 000 "$FAKE_LOCK_REF"',
  String.raw`    echo '{"ok":true,"result":{"branchDeleteOutcome":"preserved"}}';;`,
  '  "worktree create") while [ $# -gt 0 ]; do [ "$1" = --name ] && name=$2; shift; done',
  '    git -C "$FAKE_REPO" worktree add -q -b "feat/$name" "$FAKE_WT/$name" main',
  String.raw`    printf '{"ok":true,"result":{"worktree":{"path":"%s"}}}' "$FAKE_WT/$name";;`,
  // Unless a test lists its own: every Task created here, ready.
  '  "orchestration task-list") created=$(paste -sd, "$MARKER.tasks" 2>/dev/null)',
  '    printf \'{"ok":true,"result":{"tasks":%s}}\' "${FAKE_TASKS:-[$created]}";;',
  String.raw`  "orchestration dispatch") printf '{"ok":true,"result":{"dispatch":{"id":"ctx_self%s"}}}' "$n";;`,
  String.raw`  "orchestration worker-stop") echo '{"ok":true,"result":{"state":"stopped"}}';;`,
  '  "orchestration worker-read") case "$*" in',
  String.raw`    *--cursor*) echo '{"ok":true,"result":{"transcript":{"messages":[{"role":"assistant","blocks":[{"type":"text","text":"tail message"}]}]}}}';;`,
  String.raw`    *) echo '{"ok":true,"result":{"transcript":{"nextCursor":"c2","messages":[{"role":"user","blocks":[{"type":"text","text":"prompt"}]},{"role":"assistant","blocks":[{"type":"tool_use"}]}]}}}';;`,
  '    esac;;',
  String.raw`  "agent list") echo '{"ok":true,"result":{"agents":[{"orcaSessionId":"sess-1","kind":"terminal","agent":"pi","paneKey":"pane-1","repo":"repo"}]}}';;`,
  String.raw`  *) echo '{"ok":true,"result":{}}';;`,
  'esac',
]);

const CONFIG = `commands:
  verify: ["true"]
models:
  catalog:
    w: {agent: codex, model: m, effort: low}
    w2: {agent: codex, model: m2}
    t: {agent: codex, model: m, effort: high}
    both: {agent: codex}
    none: {agent: codex}
    off: {agent: codex, enabled: false}
    noagent: {model: m}
  tiers:
    fast: [both]
    work: [w, w2, both, off, noagent]
    top: [t]
`;

/** A committed repo with a config and an initialised feature `x`, and a fake orca that answers each call. */
export function scratchRun() {
  const at = scratch();
  const vars = {
    ...at.vars,
    FAKE_REPO: at.repo,
    FAKE_AGENTS: '',
    FAKE_COMMIT_IN: '',
    FAKE_WT: join(dirname(at.repo), 'wt'),
    ORCA_PANE_KEY: '',
    ORCA_TERMINAL_HANDLE: '',
    TEAM_ORCA_BIN: runOrca,
    FAKE_FAIL: '',
    FAKE_EMPTY: '',
    FAKE_DELETE_BRANCH: '',
    FAKE_LOCK_REF: '',
    FAKE_CURRENT: '',
    CLAUDE_CONFIG_DIR: join(at.repo, 'claude'),
  };
  for (const args of [
    ['config', 'user.email', 't@example.com'],
    ['config', 'user.name', 'T'],
    ['commit', '-q', '--allow-empty', '-m', 'init'],
  ]) {
    execFileSync('git', args, { cwd: at.repo, env: vars });
  }
  writeFileSync(join(at.repo, '.team/config.yaml'), CONFIG);
  const workspace = { path: at.repo, branch: 'main', selector: `path:${at.repo}` };
  const state = { feature: 'x', run: 'run_1', main: at.repo, routingLog: join(at.feature, 'routing.jsonl'), workspace, tasks: {} };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify(state));
  const call = (args: string[], extra: Record<string, string> = {}, cwd = at.repo) => exec(team, args, { cwd, env: { ...vars, ...extra } });
  /** Stdout of a command that must succeed. */
  const ok = async (args: string[]) => {
    const r = await call(args);
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  /** The command exits 1 with `message` and leaves run.json, the specs and Orca's call log as they were. */
  const refused = async (args: string[], message: RegExp, extra: Record<string, string> = {}) => {
    const before = snapshot(at);
    const r = await call(args, extra);
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, message);
    assert.equal(snapshot(at), before, args.join(' '));
  };
  return { ...at, vars, call, ok, refused };
}

/** The record `team task` stores, as far as the report commands read it. */
export const taskRecord = (role: string, kind: string) => ({
  spec: 's',
  role,
  dispatches: [{ id: 'ctx_1' }],
  kind,
  round: null,
  cause: null,
  target: null,
  routing: null,
  refs: [],
  output: 'o',
  ticket: null,
  goal: null,
});

const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
function snapshot(at: ReturnType<typeof scratch>) {
  const specs = join(at.feature, 'specs');
  return [read(join(at.feature, 'run.json')), read(at.vars.MARKER), ...(existsSync(specs) ? readdirSync(specs) : [])].join('\n');
}

export const GOAL = 'Ship export\nwith a header row';
export const SCOPE = 'src/\nand docs/';
export const BUILD_ARGS = ['start', 'builder', '--catalog', 'w', '--goal', GOAL, '--scope', SCOPE, '--selection', 'x'];
export const REVIEW = ['review', '--catalog', 't'];

type TaskOf = {
  role: string;
  kind: string;
  round: number | null;
  goal: string;
  scope: string;
  output: string;
  spec: string;
  dispatches: { terminal?: string }[];
  verdict?: string;
  processed?: { report: string; revision: string; next: string };
  title: string;
};

/** A scratch run on a feature branch, with the Task records and the steps of a review round. */
export function flow() {
  const at = scratchRun();
  appendFileSync(join(at.repo, '.git/info/exclude'), '.team\n');
  const gitAt = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env: at.vars, encoding: 'utf8' }).trim();
  const git = (...args: string[]) => gitAt(at.repo, ...args);
  git('switch', '-q', '-c', 'feat/x');
  const state = at.state();
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...state, workspace: { ...(state.workspace as object), branch: 'feat/x' } }));
  const commit = (name: string) => {
    writeFileSync(join(at.repo, name), name);
    git('add', '.');
    git('commit', '-qm', name);
    return git('rev-parse', 'HEAD');
  };
  const tasks = () => Object.entries(at.state().tasks as { [id: string]: TaskOf });
  const last = () => {
    const found = tasks().at(-1);
    assert.ok(found);
    return { id: found[0], ...found[1] };
  };
  /** As `team submit` stores it: a written report and the Task's verdict. */
  const submitted = (verdict: string, of = last().id) => {
    const found = tasks().find(([key]) => key === of);
    assert.ok(found);
    const [id, { output }] = found;
    mkdirSync(join(at.feature, 'reports'), { recursive: true });
    writeFileSync(output, `## Result\n${verdict}.\n`);
    const all = at.state();
    const record = (all.tasks as { [id: string]: object })[id];
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...all, tasks: { ...(all.tasks as object), [id]: { ...record, verdict } } }));
    return id;
  };
  const finding = async (task: string, severity = 'must') =>
    await at.ok(['finding', 'add', '--task', task, '--axis', 'spec', '--severity', severity, '--location', 'a.ts:1', 'broken']);
  const built = async () => {
    commit('one');
    await at.ok(BUILD_ARGS);
    return submitted('implemented');
  };
  const reviewed = async (verdict: string) => {
    await at.ok(REVIEW);
    return submitted(verdict);
  };
  const specText = () => readFileSync(last().spec, 'utf8');
  return { ...at, git, gitAt, commit, tasks, last, submitted, finding, built, reviewed, specText };
}
