// `.team/config.yaml` read from disk, and the catalog entry a role gets from it.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { configFile } from '../adapters/config-file.ts';
import { exec } from '../adapters/exec.ts';
import { isDirectory, isFile } from '../adapters/files.ts';
import { gitCli } from '../adapters/git-cli.ts';
import { noTracker, scriptHooks } from '../adapters/integrations.ts';
import { orcaCli } from '../adapters/orca-cli.ts';
import { openSqliteStore } from '../adapters/sqlite-store.ts';
import { noopTelemetry } from '../adapters/telemetry-noop.ts';
import { checkRoles, defaultConfig, type ProjectConfig } from '../domain/config.ts';
import type { EventType, TeamEvent } from '../domain/events.ts';
import { nextSteps } from '../domain/next.ts';
import { pickAlias } from '../domain/pick-alias.ts';
import { fold } from '../domain/state.ts';
import type { Deps } from '../shell/deps.ts';
import { runQuery } from '../shell/pipeline.ts';

const deps: Omit<Deps, 'cwd'> = {
  featureFromEnv: undefined,
  teamBin: 'team',
  skillsDir: '/skills',
  git: gitCli,
  orca: orcaCli('orca-is-not-called'),
  config: configFile,
  telemetry: noopTelemetry,
  sessions: {},
  tracker: noTracker,
  hooks: scriptHooks,
  openStore: openSqliteStore,
  teamHome: '/team',
  isFile,
  isDirectory,
  io: { out: String, err: String },
};

/** Loads a worktree whose config holds `yaml`; without it the worktree has no config. */
async function load(yaml?: string): Promise<ProjectConfig> {
  const worktree = await mkdtemp(join(tmpdir(), 'team-config-'));
  try {
    if (yaml !== undefined) {
      await mkdir(join(worktree, '.team'));
      await writeFile(join(worktree, '.team', 'config.yaml'), yaml);
    }
    return configFile.load(worktree);
  } finally {
    await rm(worktree, { recursive: true });
  }
}

const full = `
tracker: {type: none}
branches: {base: develop, naming: "{type}/{topic}"}
models:
  catalog:
    quick: {agent: codex, provider: openai, model: m1, effort: low}
    plain: {agent: pi, model: null, effort: null}
    gone: {agent: codex, enabled: false}
    deep: {agent: claude, model: m2}
  tiers:
    fast: [gone, quick, plain]
    work: [gone, quick, plain, deep]
    top: [deep]
  roles:
    builder: {prefer: [gone, plain], skill: my-builder}
    support-engineer: {tier: fast}
    qc: {tier: fast, reviews: builder}
policies:
  gate-open-once: off
  other: deny
hooks:
  run.closed: [pr.draft, .team/scripts/done]
`;

void test('a file with the retired worktree_links key still loads', async () => {
  assert.equal((await load('branches: {base: develop}\nworktree_links: [.env]\n')).base, 'develop');
});

void test('a full file, without its disabled entry', async () => {
  assert.deepEqual(await load(full), {
    base: 'develop',
    maxAgents: 3,
    catalog: { quick: { agent: 'codex', model: 'm1', effort: 'low' }, plain: { agent: 'pi' }, deep: { agent: 'claude', model: 'm2' } },
    tiers: { fast: ['quick', 'plain'], work: ['quick', 'plain', 'deep'], top: ['deep'] },
    roles: {
      builder: { tier: 'work', skill: 'my-builder', prefer: ['plain'] },
      reviewer: { tier: 'top', skill: 'team-reviewer', reviews: 'builder' },
      'support-engineer': { tier: 'fast', skill: 'team-support-engineer' },
      qc: { tier: 'fast', skill: 'qc', reviews: 'builder' },
    },
    roleOrder: 'builder support-engineer qc reviewer'.split(' '),
    policies: { 'gate-open-once': 'off', other: 'deny' },
    hooks: { 'run.closed': ['pr.draft', '.team/scripts/done'] },
  });
});

void test('defaults for a missing file, an empty one and missing keys', async () => {
  assert.deepEqual(await load(), defaultConfig);
  assert.deepEqual(await load('# nothing yet\n'), defaultConfig);
  assert.deepEqual(await load('branches: {naming: x}\nmodels: {catalog: {a: {agent: pi}}, tiers: {fast: [a]}}\npolicies:\n'), {
    ...defaultConfig,
    catalog: { a: { agent: 'pi' } },
    tiers: { fast: ['a'], work: [], top: [] },
  });
});

void test('flow.max_concurrent_agents is read, and must be a positive whole number', async () => {
  assert.equal((await load('flow: {max_concurrent_agents: 5}')).maxAgents, 5);
  assert.equal((await load('flow: {}')).maxAgents, 3);
  const refused = (bad: string) => assert.rejects(load(`flow: {max_concurrent_agents: ${bad}}`), /flow\.max_concurrent_agents: expected a whole number from 1/);
  await Promise.all(['0', '1.5', 'many'].map((bad) => refused(bad)));
});

void test('roles keep the order of the file, omitted defaults after them', async () => {
  const config = await load('models: {roles: {qc: {tier: fast, reviews: builder}, reviewer: {tier: top}}}');
  assert.deepEqual(Object.keys(config.roles), ['qc', 'reviewer', 'builder', 'support-engineer']);
  assert.deepEqual(checkRoles(config), ['qc', 'reviewer']);
});

void test('after a build, next names the first check of the file, also before a role named like a number', async () => {
  const config = await load("models: {roles: {qc: {tier: fast, reviews: builder}, '2': {tier: top, reviews: builder}}}");
  const steps: [EventType, TeamEvent['data']][] = [
    ['run.started', {}],
    ['gate.opened', { gate: 'gate1' }],
    ['gate.resolved', { gate: 'gate1', approved: true }],
    ['tickets.planned', { tickets: [{ no: 1 }] }],
    ['task.dispatched', { ticket: '01', role: 'builder', round: 1, attempt: 1, orca_task_id: 't' }],
    ['report.submitted', { orca_task_id: 't', verdict: 'implemented' }],
  ];
  const events = steps.map(([type, data], index): TeamEvent => ({ type, data, v: 1, feature: 'f', runId: 'r', actor: 'orchestrator', seq: index + 1, at: '' }));
  assert.deepEqual(
    nextSteps(fold('f', events, checkRoles(config)), config).map(({ line }) => line),
    ['team dispatch qc --ticket 01'],
  );
});

void test('a role without `skill` gets the built-in one, else team-<role>', async () => {
  const skills = async (yaml?: string) => Object.fromEntries(Object.entries((await load(yaml)).roles).map(([id, { skill }]) => [id, skill]));
  const builtIn = { builder: 'team-builder', reviewer: 'team-reviewer', 'support-engineer': 'team-support-engineer' };
  assert.deepEqual(await skills(), builtIn);
  assert.deepEqual(await skills('models: {roles: {builder: {tier: fast}, qc: {tier: top}, docs: {tier: fast}, constructor: {tier: fast}}}'), {
    ...builtIn,
    qc: 'qc',
    docs: 'team-docs',
    constructor: 'team-constructor',
  });
});

void test('tracker: only jizen with write: true is one to write to', async () => {
  const of = async (yaml: string) => (await load(yaml)).tracker;
  assert.deepEqual(await of('tracker: {type: jizen, write: true, project: p, create: true}'), { createIn: 'p' });
  assert.deepEqual(await of('tracker: {type: jizen, write: true, project: p}'), {});
  assert.equal(await of('tracker: {type: jizen, write: false, project: p, create: true}'), undefined);
  assert.equal(await of('tracker: {type: github, write: true}'), undefined);
});

void test('a malformed file is an error with its path and key', async () => {
  const cases: [string, RegExp][] = [
    ['models: [unclosed\n', /line \d+/],
    ['- a\n', /top level: expected a mapping/],
    ['branches: {base: 3}', /branches\.base: expected a non-empty string/],
    ['models: {catalog: {a: {model: m}}}', /models\.catalog\.a\.agent: missing/],
    ['models: {catalog: {a: {agent: pi, enabled: "no"}}}', /models\.catalog\.a\.enabled: expected true or false/],
    ['models: {catalog: {a: {agent: pi}}, tiers: {work: [a, b]}}', /models\.tiers\.work: "b" is not in models\.catalog/],
    ['models: {tiers: {huge: []}}', /models\.tiers\.huge: unknown, expected one of fast, work, top/],
    ['models: {tiers: {work: a}}', /models\.tiers\.work: expected a list of strings/],
    ['models: {roles: {builder: {prefer: [b]}}}', /models\.roles\.builder\.prefer: "b" is not in models\.catalog/],
    [
      'models: {catalog: {a: {agent: pi}, b: {agent: pi}}, tiers: {work: [a], top: [b]}, roles: {builder: {prefer: [b]}}}',
      /models\.roles\.builder\.prefer: "b" is not in models\.tiers\.work, the tier of role builder/,
    ],
    ['models: {roles: {qc: {reviews: builder}}}', /models\.roles\.qc\.tier: expected one of fast, work, top/],
    ['models: {roles: {builder: {skill: 3}}}', /models\.roles\.builder\.skill: expected a non-empty string/],
    ['policies: {gate-open-once: maybe}', /policies\.gate-open-once: expected one of warn, deny, off/],
    ['hooks: {run.done: [pr.draft]}', /hooks\.run\.done: unknown, expected one of run\.started/],
    ['tracker: jizen', /tracker: expected a mapping/],
    ['tracker: {write: true, project: p, create: true}', /tracker\.type: missing/],
    ['tracker: {type: 3}', /tracker\.type: expected a non-empty string/],
    ['tracker: {type: jizen, write: "yes"}', /tracker\.write: expected true or false/],
    ['tracker: {type: jizen, write: true, create: 1}', /tracker\.create: expected true or false/],
    ['tracker: {type: jizen, write: true, project: 3}', /tracker\.project: expected a non-empty string/],
    ['tracker: {type: jizen, write: true, create: true}', /tracker\.project: missing/],
  ];
  await Promise.all(
    cases.map(([yaml, expected]) =>
      assert.rejects(load(yaml), (error: Error) => {
        assert.match(error.message, /\.team\/config\.yaml: /);
        assert.match(error.message, expected);
        return true;
      }),
    ),
  );
});

void test('pickAlias: --catalog, then prefer, then the order of the tier', async () => {
  const config = await load(full);
  const alias = (role: string, flags?: { catalog?: string; tier?: string }) => {
    const picked = pickAlias(config, role, flags);
    return 'alias' in picked ? picked.alias : picked.message;
  };
  assert.deepEqual(pickAlias(config, 'builder', { catalog: 'quick', tier: 'top' }), {
    alias: 'quick',
    agent: 'codex',
    model: 'm1',
    effort: 'low',
    fallback: false,
  });
  assert.deepEqual(pickAlias(config, 'builder'), { alias: 'plain', agent: 'pi', tier: 'work', fallback: false });
  assert.equal(alias('builder', { tier: 'fast' }), 'plain');
  assert.equal(alias('builder', { tier: 'top' }), 'deep', 'prefer outside the tier is skipped');
  assert.equal(alias('support-engineer'), 'quick');
  assert.equal(alias('reviewer', { tier: 'work' }), 'quick');
});

void test('pickAlias: what cannot be picked comes with its fix', async () => {
  const config = await load(full);
  const unknown = (alias: string) => ({ message: `catalog alias "${alias}" is unknown or disabled`, fix: '--catalog with one of: quick, plain, deep' });
  assert.deepEqual(pickAlias(config, 'builder', { catalog: 'nope' }), unknown('nope'));
  assert.deepEqual(pickAlias(config, 'builder', { catalog: 'gone' }), unknown('gone'));
  assert.deepEqual(pickAlias(config, 'builder', { catalog: 'constructor' }), unknown('constructor'));
  assert.deepEqual(pickAlias(config, 'builder', { tier: 'huge' }), { message: 'tier "huge" is unknown', fix: '--tier with one of: fast, work, top' });
  assert.deepEqual(pickAlias(config, 'designer'), {
    message: 'role "designer" is unknown',
    fix: 'use one of: builder, support-engineer, qc, reviewer, or add it under models.roles in .team/config.yaml',
  });
  assert.ok('message' in pickAlias(config, 'designer', { catalog: 'quick' }), '--catalog does not make a role known');
  assert.deepEqual(pickAlias(defaultConfig, 'reviewer'), {
    message: 'no tier has an enabled catalog alias',
    fix: 'add one to models.tiers.top in .team/config.yaml, or pass --catalog',
  });
});

void test('pickAlias: an empty default tier falls back to work, top, fast; an empty --tier is refused', () => {
  const entry = { agent: 'pi' };
  const config = (tiers: Partial<ProjectConfig['tiers']>): ProjectConfig => ({
    ...defaultConfig,
    catalog: { f: entry, w: entry, t: entry },
    tiers: { ...defaultConfig.tiers, ...tiers },
  });
  const fellBack = (alias: string, tier: string) => ({ alias, ...entry, tier, fallback: true });
  assert.deepEqual(pickAlias(config({ fast: ['f'], work: ['w'] }), 'reviewer'), fellBack('w', 'work'));
  assert.deepEqual(pickAlias(config({ fast: ['f'], top: ['t'] }), 'builder'), fellBack('t', 'top'));
  assert.deepEqual(pickAlias(config({ fast: ['f'] }), 'builder'), fellBack('f', 'fast'));
  assert.deepEqual(pickAlias(config({ fast: ['f'] }), 'builder', { tier: 'work' }), {
    message: 'tier "work" has no enabled catalog alias',
    fix: 'add one to models.tiers.work in .team/config.yaml, or leave out --tier',
  });
});

void test('a linked worktree uses the config of the main checkout', async () => {
  const root = await mkdtemp(join(tmpdir(), 'team-worktree-'));
  try {
    const main = join(root, 'main');
    const linked = join(root, 'linked');
    await mkdir(join(main, '.team'), { recursive: true });
    await writeFile(join(main, '.team', 'config.yaml'), 'branches: {base: develop}');
    await exec('git', ['init', '-q'], main);
    await exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'i'], main);
    await exec('git', ['worktree', 'add', '-q', '-b', 'feat/x', linked], main);
    const base = (cwd: string) => runQuery({ ...deps, cwd }, ({ config }) => config.base, { feature: 'x' });
    assert.equal(await base(main), 'develop');
    assert.equal(await base(linked), 'develop');
  } finally {
    await rm(root, { recursive: true });
  }
});
