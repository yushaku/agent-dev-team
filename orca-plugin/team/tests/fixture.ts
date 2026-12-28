// A scratch repo with one feature and a fake orca, for running the real `bin/team`.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env } from '../config/env.ts';

export const team = join(import.meta.dirname, '../../../bin/team');

export function scratch() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'team-ts-')));
  const repo = join(root, 'repo');
  const feature = join(repo, '.team/x');
  const orca = join(root, 'orca');
  mkdirSync(feature, { recursive: true });
  const vars = {
    ...env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    TEAM_ORCA_BIN: orca,
    TEAM_FEATURE: '',
    MARKER: join(root, 'called'),
  };
  execFileSync('git', ['init', '-q', '-b', 'main', repo], { env: vars });
  writeFileSync(
    orca,
    [
      '#!/bin/sh',
      'echo "$*" >>"$MARKER"',
      'sleep "${FAKE_SLEEP:-0}"',
      'n=$(grep -c . "$MARKER")',
      String.raw`printf '{"ok":true,"result":{"gate":{"id":"gate_%s"}}}' "$n"`,
    ].join('\n'),
  );
  chmodSync(orca, 0o755);
  writeFileSync(join(feature, 'run.json'), JSON.stringify({ workspace: { path: repo }, tasks: { task_1: {} } }));
  return { repo, feature, vars, state: () => JSON.parse(readFileSync(join(feature, 'run.json'), 'utf8')) as Record<string, unknown> };
}

const RUN_ORCA = [
  '#!/bin/sh',
  'echo "$*" >>"$MARKER"',
  'n=$(grep -c . "$MARKER")',
  'if [ "$1 $2" = "$FAKE_FAIL" ]; then echo \'{"ok":false,"error":{"code":"refused"}}\'; exit 1; fi',
  'if [ "$1 $2" = "$FAKE_EMPTY" ]; then echo \'{"ok":true,"result":{}}\'; exit 0; fi',
  'case "$1 $2" in',
  String.raw`  "orchestration run-create") echo '{"ok":true,"result":{"runId":"run_1"}}';;`,
  '  "orchestration task-create") while [ $# -gt 0 ]; do [ "$1" = --spec-file ] && cp "$2" "$MARKER.spec"; shift; done',
  String.raw`    printf '{"ok":true,"result":{"taskId":"task_%s"}}' "$n";;`,
  '  "orchestration gate-create") sleep "${FAKE_SLEEP:-0}"; echo \'{"ok":true,"result":{"gate":{"id":"gate_1"}}}\';;',
  '  "orchestration worker-start") term=term_$n; while [ $# -gt 0 ]; do [ "$1" = --terminal ] && term=$2; shift; done',
  String.raw`    printf '{"ok":true,"result":{"dispatchId":"ctx_%s","terminal":"%s"}}' "$n" "$term";;`,
  String.raw`  "agent installed") echo '{"ok":true,"result":{"agents":[{"id":"ghost","name":"Ghost"}]}}';;`,
  String.raw`  *) echo '{"ok":true,"result":{}}';;`,
  'esac',
].join('\n');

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
  const vars = { ...at.vars, FAKE_FAIL: '', FAKE_EMPTY: '', CLAUDE_CONFIG_DIR: join(at.repo, 'claude') };
  writeFileSync(at.vars.TEAM_ORCA_BIN, RUN_ORCA);
  for (const args of [
    ['config', 'user.email', 't@example.com'],
    ['config', 'user.name', 'T'],
    ['commit', '-q', '--allow-empty', '-m', 'init'],
  ]) {
    execFileSync('git', args, { cwd: at.repo, env: vars });
  }
  writeFileSync(join(at.repo, '.team/config.yaml'), CONFIG);
  const workspace = { path: at.repo, branch: 'main', selector: `path:${at.repo}` };
  const state = { run: 'run_1', main: at.repo, routingLog: join(at.feature, 'routing.jsonl'), workspace, tasks: {} };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify(state));
  const call = (args: string[], extra: Record<string, string> = {}, cwd = at.repo) =>
    spawnSync(team, args, { cwd, env: { ...vars, ...extra }, encoding: 'utf8' });
  /** Stdout of a command that must succeed. */
  const ok = (args: string[]) => {
    const r = call(args);
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  /** The command exits 1 with `message` and leaves run.json, the specs and Orca's call log as they were. */
  const refused = (args: string[], message: RegExp, extra: Record<string, string> = {}) => {
    const before = snapshot(at);
    const r = call(args, extra);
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
  dispatches: [],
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
