// init, spec text, dispatch, status, read, retry, solo, submit's send, whoami and agents against a fake orca.
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { exec, flow, scratchRun, team, test } from './fixture.ts';

type At = ReturnType<typeof scratchRun>;
type Stored = { dispatches: { id: string; terminal?: string }[]; output: string; done?: string; self?: { dispatch: string }; processed?: { next: string } };

const SELECTION = '--selection';
const CONFIG = '.team/config.yaml';
const HANDOFF = 'handoff.md';
const OBJECTIVE = 'CSV export';
const FLAG = '--objective';
const EXCLUDE = '.git/info/exclude';
const SPACED = 'local settings';
const IGNORED = '.team\nclaude\n';
const work = ['--goal', 'g', '--scope', 's', SELECTION, 'x'];
const builder = ['start', 'builder', '--catalog', 'w', ...work];
const NO_STAGING = 'no staging';
const PANE = { ORCA_PANE_KEY: 'pane-1', ORCA_TERMINAL_HANDLE: 'term_me' };

const read = (path: string) => readFileSync(path, 'utf8');
const calls = (at: At) => read(at.vars.MARKER);
const stored = (at: At, feature = 'x') => (JSON.parse(read(join(at.repo, '.team', feature, 'run.json'))) as { tasks: Record<string, Stored> }).tasks;
const first = (at: At, feature = 'x') => {
  const [entry] = Object.entries(stored(at, feature));
  assert.ok(entry);
  return { id: entry[0], ...entry[1] };
};
const tasksListed = (...entries: [string, string][]) => ({
  FAKE_TASKS: JSON.stringify(entries.map(([id, status]) => ({ id, status, title: `builder: ${id}` }))),
});
/** Replaces the FILL lines under Result and Evidence. */
const fill = (path: string, result: string, evidence = 'checked') => {
  const rows = read(path).split('\n');
  writeFileSync(path, rows.map((l, i) => (l.startsWith('FILL:') ? (rows[i - 1] === '## Result' ? result : evidence) : l)).join('\n'));
};

test('init creates the worktree with its links, records the coordinator and, on a rerun, links what was added', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  writeFileSync(join(at.repo, EXCLUDE), IGNORED);
  writeFileSync(join(at.repo, '.env'), 'secret\n');
  const config = join(at.repo, CONFIG);
  writeFileSync(config, `${read(config).replace('w: {agent: codex', 'w: {agent: claude')}worktree_links: [.env]\n`);
  mkdirSync(join(at.repo, 'claude'));
  writeFileSync(join(at.repo, 'claude/settings.json'), '{"sandbox":{"enabled":true}}');
  const made = await at.call(['init', 'y', FLAG, OBJECTIVE], PANE);
  assert.equal(made.status, 0, made.stderr);
  assert.match(made.stderr, /^\{"team":"init","run":"run_1"\}$/m);
  assert.match(made.stderr, /Claude workers cannot write .*\.team/);
  const path = join(at.vars.FAKE_WT, 'y');
  assert.equal(readlinkSync(join(path, '.env')), join(at.repo, '.env'));
  assert.ok(existsSync(join(path, '.team/y/run.json')));
  assert.match(read(join(at.repo, '.team/y', HANDOFF)), /Coordinator: pi terminal, terminal term_me, orca_session_id:sess-1/);
  assert.match(calls(at), /--base-branch main[\s\S]*--workspace-status in-progress/);
  writeFileSync(join(at.repo, SPACED), 'x\n');
  writeFileSync(config, read(config).replace('[.env]', '[.env, "local settings", .missing]'));
  const again = await at.call(['init', 'y', FLAG, OBJECTIVE]);
  assert.match(again.stderr, /reusing .*run\.json[\s\S]*missing .*\.missing/);
  assert.equal(readlinkSync(join(path, SPACED)), join(at.repo, SPACED));
  assert.equal(at.gitAt(path, 'status', '--porcelain'), '');
  assert.equal(calls(at).match(/run-create/g)?.length, 1);
  assert.match(again.stderr, /Claude workers cannot write/);
  const dispatched = await at.call(['start', 'y', 'builder', '--catalog', 'w', ...work]);
  assert.match(dispatched.stderr, /Claude workers cannot write/);
  const sandbox = { sandbox: { enabled: true, filesystem: { allowWrite: [join(at.repo, '.team')] } } };
  writeFileSync(join(at.repo, 'claude/settings.json'), JSON.stringify(sandbox));
  assert.doesNotMatch((await at.call(['init', 'y', FLAG, OBJECTIVE])).stderr, /cannot write/);
});

test('init leaves a file that is already in the worktree where a new link would go', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  writeFileSync(join(at.repo, EXCLUDE), IGNORED);
  await at.ok(['init', 'y', FLAG, OBJECTIVE]);
  const own = join(at.vars.FAKE_WT, 'y', '.env');
  writeFileSync(own, 'mine\n');
  writeFileSync(join(at.repo, '.env'), 'main\n');
  appendFileSync(join(at.repo, CONFIG), 'worktree_links: [.env]\n');
  await at.ok(['init', 'y', FLAG, OBJECTIVE]);
  assert.ok(lstatSync(own).isFile());
  assert.equal(read(own), 'mine\n');
});

test('spec writes the Run, the routing, the config constraints and the extras; dispatch prefills the report', async () => {
  const at = flow();
  const config = join(at.repo, CONFIG);
  writeFileSync(config, `${read(config)}gortex: on\nhuman_only: ["device testing"]\nmatt:\n  glossary: GLOSSARY.md\n  adr: docs/adr/\n`);
  const spec = await at.ok(['spec', 'builder', '--catalog', 'w', ...work, '--constraint', 'UI rules.', '--skill', '/s/x.md', '--ref', 'a.md', '--ref', 'b.md']);
  assert.match(spec, /specs\/01-builder\.md$/);
  const text = read(spec);
  for (const line of [
    /^Run: run_1$/m,
    /^Routing: \{"tier":"work","catalog":"w","agent":"codex","model":"m","effort":"low"\}$/m,
    /^Spec: none \(no to-spec for this feature\)$/m,
    /^Evidence: true$/m,
    /^Constraints: Finish: .*team submit <Output path>.*do not send worker_done yourself/m,
    /^Constraints: .*Glossary: GLOSSARY\.md\. ADRs: docs\/adr\/\. Human only \(list for the PO, do not perform\): device testing\. Code search: gortex MCP first.* UI rules\.$/m,
    /^Skills: .*first; \/s\/x\.md$/m,
    /^Refs: a\.md; b\.md$/m,
  ]) {
    assert.match(text, line);
  }
  const started = await at.call(['start', spec]);
  assert.equal(started.status, 0, started.stderr);
  const task = at.last();
  assert.match(started.stderr, new RegExp(`\\{"team":"dispatch","run":"run_1","task":"${task.id}","dispatch":"ctx_\\d+"\\}`));
  assert.match(calls(at), /worker-start .*--keep-open --worktree path:\S+ --agent codex --model m --effort low/);
  const report = read(task.output);
  assert.match(report, new RegExp(`^Task: ${task.id}$`, 'm'));
  assert.match(report, /^<!-- team skeleton.*submit \S+ -->$/m);
  const logged = JSON.parse(read(join(at.feature, 'routing.jsonl'))) as { dispatch: string };
  const [dispatch] = stored(at)[task.id].dispatches;
  assert.equal(logged.dispatch, dispatch.id);
  assert.match(read(await at.ok(['spec', 'reviewer', '--catalog', 't', ...work])), new RegExp(`^Peers: ${task.id} builder dispatch:${dispatch.id}$`, 'm'));
  const written = `${report.replace(/^<!--.*\n/, '')}implemented\n`;
  const reused = await at.ok(['start', 'builder', '--kind', 'delivery', '--round', '2', '--reuse', 'builder', ...work]);
  assert.match(reused, /"dispatch":"ctx_\d+"/);
  assert.equal(at.last().dispatches[0].terminal, dispatch.terminal);
  assert.equal(at.last().title, 'builder: delivery r2: g');
  assert.match(read(at.last().spec), /^Routing: \{"tier":"work","catalog":"w"/m);
  const extra = await at.ok(['spec', 'reviewer', '--catalog', 't', '--kind', 're-review', '--round', '1', ...work, '--skill', '/x/SKILL.md']);
  assert.match(read(extra), /^Skills: \S+team-reviewer\/SKILL\.md first; \/x\/SKILL\.md$/m);
  writeFileSync(task.output, written);
  const again = await at.call(['dispatch', 'x', task.id, '--terminal', dispatch.terminal ?? '']);
  assert.match(again.stderr, /kept earlier report/);
  assert.equal(read(task.output.replace(/\.md$/, `-${dispatch.id}.md`)), written);
  assert.doesNotMatch(
    calls(at)
      .split('\n')
      .findLast((l) => l.includes('worker-start')) ?? '',
    /--agent/,
  );
});

test('status joins Orca Tasks with stored verdicts and warns about what was not processed', async () => {
  const at = flow();
  const build = await at.built();
  const rows = async (env: Record<string, string>) => {
    const r = await at.call(['status', '--json'], env);
    return JSON.parse(r.stdout) as { tasks: { verdict: string; dispatch: string }[]; warnings: string[] };
  };
  const done = await rows(tasksListed([build, 'completed'], ['task_other', 'dispatched']));
  assert.deepEqual(
    done.tasks.map((t) => t.verdict),
    ['implemented', '-'],
  );
  assert.match(done.tasks[0].dispatch, /^ctx_/);
  assert.match(done.warnings[0], /^not processed: reports\/01-builder\.md/);
  assert.equal((await rows(tasksListed(['task_other', 'completed']))).tasks[0].verdict, 'missing');
  writeFileSync(join(at.feature, HANDOFF), 'x\n'.repeat(45));
  const table = await at.call(['status'], tasksListed([build, 'completed']));
  assert.match(table.stdout, /01-builder\.md {2}implemented\n/);
  assert.doesNotMatch(table.stdout, /handoff/);
  mkdirSync(join(at.repo, '.team/y'));
  writeFileSync(join(at.repo, '.team/y/run.json'), read(join(at.feature, 'run.json')));
  assert.match((await at.call(['status'])).stderr, /which feature/);
  assert.equal((await at.call(['status'], { TEAM_FEATURE: 'x' })).status, 0);
});

test('status warns about a failed round without a verdict, not about a Task that never had a worker', async () => {
  const at = flow();
  await at.ok(builder);
  const failed = at.last().id;
  const never = await at.ok(['task', await at.ok(['spec', ...builder.slice(1)])]);
  const { stdout } = await at.call(['status'], tasksListed([failed, 'failed'], [never, 'failed']));
  assert.match(stdout, /^warn: not processed: reports\/01-builder\.md \(no stored verdict/m);
  assert.doesNotMatch(stdout, /^warn: .*02-builder/m);
});

test('status expects no report from a Dispatch close stopped, but does from a later one', async () => {
  const at = flow();
  await at.ok(builder);
  const { id, dispatches } = at.last();
  const warned = async (cancelled: string) => {
    const state = at.state();
    const tasks = state.tasks as { [key: string]: object };
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...state, tasks: { ...tasks, [id]: { ...tasks[id], cancelled } } }));
    return (await at.call(['status'], tasksListed([id, 'failed']))).stdout.includes('not processed');
  };
  assert.equal(await warned((dispatches[0] as { id: string }).id), false);
  assert.equal(await warned('ctx_earlier'), true);
});

test('read follows the cursor to the tail and shows only messages with text', async () => {
  const at = scratchRun();
  await at.ok(builder);
  const out = await at.ok(['read', 'builder', '--last', '2']);
  assert.match(out, /--- user\nprompt\n--- assistant\ntail message$/);
  assert.match(out, /^task_\d+ {2}ctx_\d+\n/);
  await at.refused(['read', 'builder', '--last', '0'], /not a positive number/);
});

test('retry stops the Dispatch and starts another, with --fresh in place of a reason', async () => {
  const at = scratchRun();
  await at.ok(builder);
  const { id, dispatches } = first(at);
  await at.refused(['retry', id], /--reason required/);
  const done = await at.call(['retry', id, '--reason', 'x'], tasksListed([id, 'completed']));
  assert.match(done.stderr, /is completed/);
  const handoff = join(at.feature, HANDOFF);
  const retried = async (args: string[]) => {
    const old = first(at).dispatches.at(-1)?.id ?? '';
    await at.ok(['retry', id, ...args]);
    const next = first(at).dispatches.at(-1)?.id ?? '';
    assert.notEqual(next, old);
    assert.match(calls(at), new RegExp(`worker-stop --dispatch ${old} [\\s\\S]*task-update --id ${id} --status ready[\\s\\S]*worker-start `));
    return `- Retry: ${id} | ${old} -> ${next}`;
  };
  const failed = await retried(['--reason', 'Insufficient balance', '--catalog', 'w2']);
  const fresh = await retried(['--fresh']);
  assert.equal(read(handoff), `${failed} | w2 | Insufficient balance\n${fresh} | w2 | fresh session\n`);
  assert.equal(dispatches.length, 1);
});

test('solo works a QC Task in this session and resumes it; submit closes it', async () => {
  const at = scratchRun();
  writeFileSync(join(at.repo, EXCLUDE), 'claude\n'); // a repo without init-team
  const solo = ['solo', 'api', '--role', 'qc', '--goal', 'Add GET /health'];
  await at.refused(['solo', 'api', '--role', 'builder', '--goal', 'x'], /--role must be qc/);
  const made = await at.call(solo, PANE);
  assert.equal(made.status, 0, made.stderr);
  const out = JSON.parse(made.stdout) as { task: string; report: string; dispatch: string };
  assert.match(calls(at), new RegExp(`orchestration dispatch --task ${out.task} --to term_me --run run_1`));
  assert.doesNotMatch(calls(at), /worktree create/);
  assert.match(made.stderr, /"team":"init"[\s\S]*"team":"task"[\s\S]*"team":"dispatch"/);
  assert.match(read(join(at.repo, EXCLUDE)), /^\/\.team$/m);
  assert.match(read(out.report), /^## Human review$[\s\S]*/m);
  assert.match(read(join(at.repo, '.team/api/specs/01-qc.md')), /"kind":"qc"/);
  assert.match(read(out.report), /^Role: qc$[\s\S]*^Dispatch: ctx_self\d+$/m);
  assert.match(read(join(at.repo, '.team/api', HANDOFF)), /^- Skills: qc\.$/m);
  const listed = tasksListed([out.task, 'dispatched']);
  assert.match((await at.call(solo, { ...PANE, ...listed })).stderr, new RegExp(`resuming ${out.task}`));
  assert.equal(calls(at).match(/task-create/g)?.length, 1);
  fill(out.report, NO_STAGING);
  writeFileSync(out.report, read(out.report).replaceAll(/^## Findings\n.*$/gm, '## Findings\nQ1'));
  await at.ok(['submit', out.report, '--verdict', 'blocked']);
  assert.equal(first(at, 'api').done, undefined);
  assert.equal(first(at, 'api').processed?.next, 'PO');
  assert.doesNotMatch(calls(at), /task-update|orchestration send/);
  assert.match(await at.ok(['submit', out.report, '--verdict', 'ship']), /: completed \(qc\)/);
  assert.equal(first(at, 'api').done, 'ship');
  assert.match(calls(at), /task-update --id \S+ --run run_1 --status completed --result ship\./);
  const refused = await at.call(['solo', 'api', '--role', 'qc', '--goal', 'again'], { FAKE_FAIL: 'orchestration task-create', FAKE_CURRENT: 'run_other' });
  assert.match(refused.stderr, /removed .*02-qc\.md/);
  assert.match(calls(at), /orchestration run-use --id run_1/);
});

/** `team solo` run again and again for one QC Task, in the session `env` describes. */
function soloLogin() {
  const at = scratchRun();
  writeFileSync(join(at.repo, EXCLUDE), IGNORED);
  const start = async (env: Record<string, string>) => {
    const r = await at.call(['solo', 'api', '--role', 'qc', '--goal', 'login'], env);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout) as { task: string; report: string; dispatch: string };
  };
  return { at, start };
}

test('solo resumes a draft as the worker left it, on the Dispatch it now has', async () => {
  const { at, start } = soloLogin();
  const made = await start(PANE);
  const draft = read(made.report).replace(/^FILL: coverage.*$/m, 'login: pass\nDispatch: quoted');
  writeFileSync(made.report, draft);
  await start({ ...PANE, ...tasksListed([made.task, 'dispatched']) });
  assert.equal(read(made.report), draft);
  const again = await start(PANE);
  assert.notEqual(again.dispatch, made.dispatch);
  assert.equal(read(made.report), draft.replace(made.dispatch, again.dispatch));
  fill(made.report, NO_STAGING);
  await at.ok(['submit', made.report, '--verdict', 'ship']);
});

test('solo resumed outside Orca drops the stopped Dispatch from the Task and the report alike', async () => {
  const { at, start } = soloLogin();
  const made = await start(PANE);
  fill(made.report, NO_STAGING);
  const draft = read(made.report);
  assert.equal((await start({})).dispatch, 'none');
  assert.equal(read(made.report), draft.replace(made.dispatch, 'none'));
  const submit = ['submit', made.report, '--verdict', 'ship'];
  writeFileSync(made.report, draft);
  assert.match((await at.call(submit)).stderr, new RegExp(`Dispatch ${made.dispatch} of ${made.task} was replaced by none`));
  rmSync(made.report);
  await start({});
  fill(made.report, NO_STAGING);
  await at.ok(submit);
});

test('submit sends worker_done with the identity, outcome and report, and drops the skeleton', async () => {
  const at = flow();
  at.commit('one');
  await at.ok(builder);
  const { id, output } = at.last();
  await at.ok(['verify']);
  fill(output, '--csv works.');
  assert.match((await at.call(['submit', output])).stderr, /pass --from/);
  const sent = await at.call(['submit', output, '--summary', 'Added --csv.'], PANE);
  assert.match(sent.stdout, /worker_done sent \(succeeded\)/);
  assert.match(
    calls(at),
    new RegExp(
      `orchestration send --from orca_session_id:sess-1 --type worker_done --subject builder: implemented\\. --csv works\\. --body Added --csv\\. Report: ${output} --task-id ${id} --dispatch-id ctx_\\d+ --outcome succeeded --report-path ${output}`,
    ),
  );
  const report = read(output);
  assert.match(report, new RegExp(`^Revision: ${at.git('rev-parse', 'HEAD')} \\(clean\\)$`, 'm'));
  assert.doesNotMatch(report, /^<!--|^OPTIONAL|^## Leftovers/m);
  await at.ok(['submit', output, '--from', 'orca_session_id:x', '--blocked', 'npm missing']);
  assert.match(calls(at), /--from orca_session_id:x .*--outcome failed/);
});

test('whoami outside Orca has no identity', async () => {
  const at = scratchRun();
  assert.equal((JSON.parse(await at.ok(['whoami'])) as { terminal: string | null }).terminal, null);
});

/** A HOME with fake agent CLIs and their settings. */
function agentHost(at: At) {
  const root = join(dirname(at.repo), 'agents');
  const bin = join(root, 'bin');
  const home = join(root, 'home');
  for (const dir of [bin, join(home, '.codex'), join(home, '.claude'), join(home, '.hermes')]) {
    mkdirSync(dir, { recursive: true });
  }
  const help = "  --effort <level>   Effort level\n                     (low, medium, high)\n  --model <model>    alias (e.g. 'fable' or 'opus')\n  --other\n";
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\ncat <<'X'\n${help}X\n`);
  for (const name of ['codex', 'hermes']) {
    writeFileSync(join(bin, name), '#!/bin/sh\n');
  }
  for (const name of ['claude', 'codex', 'hermes']) {
    chmodSync(join(bin, name), 0o755);
  }
  const models = [
    { slug: 'gx-1', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] },
    { slug: 'hidden', visibility: 'hide' },
  ];
  writeFileSync(join(home, '.codex/models_cache.json'), JSON.stringify({ models }));
  writeFileSync(join(home, '.codex/config.toml'), 'model = "gx-1"\nmodel_reasoning_effort = "low"\n');
  writeFileSync(join(home, '.hermes/config.yaml'), 'model:\n  default: m-9\n  provider: acme\n');
  const env = { ...at.vars, HOME: home, CLAUDE_CONFIG_DIR: join(home, '.claude'), PATH: `${bin}:/usr/bin:/bin:${dirname(process.execPath)}` };
  return (...args: string[]) => exec(team, ['agents', ...args], { cwd: at.repo, env });
}

test('agents reads each CLI and --check reports what a launch would refuse', async () => {
  const at = scratchRun();
  at.vars.FAKE_AGENTS = JSON.stringify(['claude', 'codex', 'hermes', 'ghost'].map((id) => ({ id })));
  const agents = agentHost(at);
  const found = JSON.parse((await agents('--json')).stdout) as {
    agents: {
      id: string;
      cli: string | null;
      models: { id: string; efforts: string[] }[];
      launch: { model: boolean; effort: string[] };
      default: { model: string };
    }[];
  };
  const [claude, codex, hermes, ghost] = found.agents;
  assert.equal(ghost.cli, null);
  assert.deepEqual(codex.models, [{ id: 'gx-1', efforts: ['low', 'high'] }]);
  assert.equal(codex.default.model, 'gx-1');
  assert.deepEqual(
    claude.models.map((m) => m.id),
    ['haiku', 'sonnet', 'opus', 'fable'],
  );
  assert.deepEqual(claude.launch.effort, ['low', 'medium', 'high']);
  assert.deepEqual([hermes.launch.model, hermes.default.model], [false, 'acme/m-9']);
  const config = join(at.repo, CONFIG);
  const catalog = (entries: string[], tiers: string) => `models:\n  catalog:\n${entries.map((e) => `    ${e}\n`).join('')}  tiers:\n${tiers}`;
  writeFileSync(
    config,
    catalog(
      [
        'c-fast: {agent: claude, model: haiku, effort: low}',
        'x-work: {agent: codex, model: gx-1, effort: medium}',
        'x-gone: {agent: codex, model: gx-2, effort: null}',
        'h-any: {agent: hermes, model: m-9, effort: null}',
        'g-off: {agent: zed, model: null, enabled: false}',
      ],
      '    fast: [c-fast, h-any]\n    work: [x-work, x-gone, nope]\n',
    ),
  );
  const bad = await agents('--check');
  assert.equal(bad.status, 1);
  for (const line of [
    /error: catalog\.x-work: gx-1 supports effort low\|high, not medium/,
    /error: catalog\.x-gone: model gx-2 is not in/,
    /error: catalog\.c-fast: Orca refuses an effort for haiku/,
    /error: catalog\.h-any: Orca ignores --model for hermes/,
    /error: tiers\.work: nope is not in catalog/,
    /warn: {2}catalog\.g-off: agent zed is not installed/,
  ]) {
    assert.match(bad.stdout, line);
  }
  writeFileSync(
    config,
    catalog(
      ['c-fast: {agent: claude, model: haiku, effort: null}', 'x-work: {agent: codex, model: gx-1, effort: high}'],
      '    fast: [c-fast]\n    work: [x-work]\n    top: [x-work]\n',
    ),
  );
  assert.match((await agents('--check')).stdout, /^models: ok/m);
});
