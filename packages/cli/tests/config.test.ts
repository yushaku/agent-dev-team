// `.team/config.yaml` read from disk, and the catalog entry a role gets from it.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { configFile } from '../adapters/config-file.ts';
import { defaultConfig, type ProjectConfig } from '../domain/config.ts';
import { pickAlias } from '../domain/pick-alias.ts';

/** Loads a worktree whose config holds `yaml`; without it the worktree has no config. */
async function load(yaml?: string): Promise<ProjectConfig> {
  const worktree = await mkdtemp(join(tmpdir(), 'team-config-'));
  try {
    if (yaml !== undefined) {
      await mkdir(join(worktree, '.team'));
      await writeFile(join(worktree, '.team', 'config.yaml'), yaml);
    }
    return await configFile.load(worktree);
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
    work: [quick, plain, deep]
    top: [deep]
  roles:
    builder: {prefer: [gone, plain]}
    support-engineer: {tier: fast}
    qc: {tier: fast, reviews: builder}
policies:
  gate-open-once: off
  other: deny
hooks:
  run.closed: [pr.draft, .team/scripts/done]
`;

void test('a full file, without its disabled entry', async () => {
  assert.deepEqual(await load(full), {
    base: 'develop',
    catalog: { quick: { agent: 'codex', model: 'm1', effort: 'low' }, plain: { agent: 'pi' }, deep: { agent: 'claude', model: 'm2' } },
    tiers: { fast: ['quick', 'plain'], work: ['quick', 'plain', 'deep'], top: ['deep'] },
    roles: {
      builder: { tier: 'work', prefer: ['plain'] },
      reviewer: { tier: 'top', reviews: 'builder' },
      'support-engineer': { tier: 'fast' },
      qc: { tier: 'fast', reviews: 'builder' },
    },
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
    ['models: {roles: {qc: {reviews: builder}}}', /models\.roles\.qc\.tier: expected one of fast, work, top/],
    ['policies: {gate-open-once: maybe}', /policies\.gate-open-once: expected one of warn, deny, off/],
    ['hooks: {run.done: [pr.draft]}', /hooks\.run\.done: unknown, expected one of run\.started/],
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
  assert.deepEqual(pickAlias(config, 'builder', { catalog: 'quick', tier: 'top' }), { alias: 'quick', agent: 'codex', model: 'm1', effort: 'low' });
  assert.deepEqual(pickAlias(config, 'builder'), { alias: 'plain', agent: 'pi' });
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
    fix: 'use one of: builder, reviewer, support-engineer, qc, or add it under models.roles in .team/config.yaml',
  });
  assert.deepEqual(pickAlias(defaultConfig, 'builder'), {
    message: 'tier "work" has no enabled catalog alias for builder',
    fix: 'add one to models.tiers.work in .team/config.yaml, or pass --tier or --catalog',
  });
});
