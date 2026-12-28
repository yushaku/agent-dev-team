// The repo's own guards: the pre-commit bundle hook, the hook path bin/setup sets, the dev scripts without node_modules.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { env } from '../config/env.ts';

const REPO = join(import.meta.dirname, '../..');
const SOURCE = 'cli/main.ts';
const BUNDLE = 'bin/team.mjs';

/** A git repo with copies of `files`, and a `bin/` of fake tools first on PATH. */
function copyOf(context: TestContext, files: string[], tools: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'team-repo-'));
  context.after(() => {
    rmSync(root, { recursive: true });
  });
  const write = (file: string, body: string, mode = 0o644) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), body, { mode });
  };
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO, file), join(root, file));
  }
  for (const [name, body] of Object.entries(tools)) {
    write(`fake/${name}`, `#!/bin/sh\n${body}\n`, 0o755);
  }
  const vars = { ...env, HOME: join(root, 'home'), PATH: `${join(root, 'fake')}:${env.PATH ?? ''}`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, env: vars, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  return { root, write, git, vars };
}

/** Stands for `pnpm --dir <cli> bundle`: the bundle is a copy of main.ts. */
const BUNDLER = 'cp "$2/main.ts" "$2/../bin/team.mjs"';

function hooked(context: TestContext, bundler = BUNDLER) {
  const at = copyOf(context, ['.githooks/pre-commit'], { pnpm: bundler });
  at.write(SOURCE, 'one\n');
  at.write(BUNDLE, 'one\n');
  at.git('add', 'cli', 'bin');
  at.git('commit', '-qm', 'init');
  at.git('config', 'core.hooksPath', '.githooks');
  const commit = () => spawnSync('git', ['commit', '-qm', 'change'], { cwd: at.root, env: at.vars, encoding: 'utf8' });
  const committed = () => at.git('show', `HEAD:${BUNDLE}`);
  return { ...at, commit, committed };
}

void test('the pre-commit hook rebuilds and stages the bundle of a cli source change', (context) => {
  const at = hooked(context);
  at.write(SOURCE, 'two\n');
  at.git('add', SOURCE);
  assert.equal(at.commit().status, 0);
  assert.equal(at.committed(), 'two\n');
});

void test('the pre-commit hook leaves the bundle alone for tests and files outside cli/', (context) => {
  const at = hooked(context, 'exit 1');
  at.write('cli/tests/a.test.ts', 'x');
  at.write('README.md', 'x');
  at.git('add', '.');
  assert.equal(at.commit().status, 0);
});

void test('a cli source change with a bundle that cannot be rebuilt from the staged source is not committed', (context) => {
  const failing = hooked(context, 'echo no bundler >&2; exit 1');
  failing.write(SOURCE, 'two\n');
  failing.git('add', SOURCE);
  assert.notEqual(failing.commit().status, 0);
  const partial = hooked(context);
  partial.write(SOURCE, 'two\n');
  partial.git('add', SOURCE);
  partial.write(SOURCE, 'three\n');
  const refused = partial.commit();
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /unstaged changes under cli\//);
  assert.equal(partial.committed(), 'one\n');
});

void test('the pre-commit hook builds with the dependencies of the staged lockfile', (context) => {
  // install puts the lockfile's version in place; the bundle holds whatever version is in place.
  const at = hooked(context, 'case $3 in install) cp "$2/pnpm-lock.yaml" "$2/../installed";; *) cp "$2/../installed" "$2/../bin/team.mjs";; esac');
  at.write('installed', 'version-1\n');
  at.write('cli/pnpm-lock.yaml', 'version-2\n');
  at.git('add', 'cli');
  assert.equal(at.commit().status, 0);
  assert.equal(at.committed(), 'version-2\n');
});

void test('bin/setup enables the versioned hooks, --check does not', (context) => {
  const at = copyOf(context, ['bin/setup', 'bin/team'], { pnpm: 'exit 0', npx: 'exit 0', team: 'exit 0' });
  at.write('skills-lock.json', '{"skills":{}}');
  at.write('skills/a/SKILL.md', 'a');
  const setup = (...args: string[]) =>
    spawnSync('bash', ['bin/setup', ...args, '--bin-dir', join(at.root, 'fake-bin')], { cwd: at.root, env: at.vars, encoding: 'utf8' });
  const hooks = () => spawnSync('git', ['config', 'core.hooksPath'], { cwd: at.root, env: at.vars, encoding: 'utf8' }).stdout;
  setup('--check');
  assert.equal(hooks(), '');
  const r = setup();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(hooks(), '.githooks\n');
});

void test('a dev script without cli/node_modules names the install command', (context) => {
  const at = copyOf(context, ['cli/package.json', 'cli/pnpm-workspace.yaml', 'cli/scripts/deps.sh'], {});
  const manifest = JSON.parse(readFileSync(join(at.root, 'cli/package.json'), 'utf8')) as { scripts: Record<string, string> };
  for (const script of Object.keys(manifest.scripts).filter((name) => name !== 'bundle:check')) {
    const r = spawnSync('pnpm', ['--dir', 'cli', 'run', script], { cwd: at.root, env: at.vars, encoding: 'utf8' });
    assert.notEqual(r.status, 0, script);
    assert.match(r.stderr + r.stdout, /run pnpm --dir cli install/, script);
  }
});
