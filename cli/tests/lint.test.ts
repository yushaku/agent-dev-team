// The lint gate refuses imports that cross a module boundary or leave cli/.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test, type TestContext } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { ESLint } from 'eslint';

const RUN = 'state/run.ts';
const LINKS = '../workspace/links.ts';
const TABLE = '../agents/table.ts';
const BOUNDARIES = 'boundaries/dependencies';

void test('ESLint rejects imports across modules and out of the package', async (context) => {
  const root = join(import.meta.dirname, '..');
  const eslint = new ESLint({ cwd: root });
  // A real file outside the repository, so only the package boundary can refuse it.
  const outside = mkdtempSync(join(tmpdir(), 'team-lint-'));
  context.after(() => {
    rmSync(outside, { recursive: true });
  });
  writeFileSync(join(outside, 'other.ts'), '');
  const probes = [
    [RUN, LINKS, BOUNDARIES],
    [RUN, TABLE, BOUNDARIES],
    ['agents/check.ts', LINKS, BOUNDARIES],
    ['workspace/links.ts', TABLE, BOUNDARIES],
    [RUN, '../../orca-plugin/ledger/json.ts', 'import-x/no-restricted-paths'],
    [RUN, relative(join(root, 'state'), join(outside, 'other.ts')), 'import-x/no-restricted-paths'],
  ] as const;
  await Promise.all(
    probes.map(async ([filePath, from, rule]) => {
      const [result] = await eslint.lintText(`export * from '${from}';`, { filePath });
      assert.ok(result);
      assert.ok(
        result.messages.some((message) => message.ruleId === rule),
        `${filePath}: expected ${rule}; got ${JSON.stringify(result.messages)}`,
      );
    }),
  );
});

/** An empty package with this one's lint setup, removed after the test. */
function packageCopy(context: TestContext) {
  const root = join(import.meta.dirname, '..');
  // The real path: macOS tmpdir is itself a link, and the rule compares paths.
  const copy = realpathSync(mkdtempSync(join(tmpdir(), 'team-lint-linked-')));
  context.after(() => {
    rmSync(copy, { recursive: true });
  });
  for (const file of ['eslint.config.mjs', 'tsconfig.json', 'package.json']) {
    copyFileSync(join(root, file), join(copy, file));
  }
  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'));
  return copy;
}

void test('ESLint rejects a file in a folder that has no module category', async (context) => {
  const copy = packageCopy(context);
  mkdirSync(join(copy, 'metrics'));
  writeFileSync(join(copy, 'metrics/read.ts'), 'export const read = 1;\n');
  const [result] = await new ESLint({ cwd: copy }).lintFiles(['metrics/read.ts']);
  assert.deepEqual(
    result.messages.map((message) => message.ruleId),
    ['boundaries/no-unknown-files'],
  );
});

void test('ESLint accepts a declared package when node_modules is a symlink', async (context) => {
  const copy = packageCopy(context);
  writeFileSync(join(copy, 'main.ts'), "export * from '@stricli/core';\n");
  const [result] = await new ESLint({ cwd: copy }).lintFiles(['main.ts']);
  assert.ok(result);
  assert.deepEqual(result.messages, []);
});

void test('the lint scan refuses a symlink that git tracks', (context) => {
  const copy = packageCopy(context);
  mkdirSync(join(copy, 'scripts'));
  copyFileSync(join(import.meta.dirname, '../scripts/check-loosening.mjs'), join(copy, 'scripts/check-loosening.mjs'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: copy });
  const scan = () => spawnSync('node', ['scripts/check-loosening.mjs'], { cwd: copy, encoding: 'utf8' });
  git('init', '-q');
  git('add', 'scripts');
  assert.equal(scan().status, 0, scan().stdout);
  symlinkSync('../outside.ts', join(copy, 'linked.ts'));
  git('add', 'linked.ts');
  const refused = scan();
  assert.equal(refused.status, 1);
  assert.equal(refused.stdout, 'linked.ts: tracked symlink\n');
});

void test('bundle:check refuses a bundle that git does not track', (context) => {
  const root = mkdtempSync(join(tmpdir(), 'team-bundle-'));
  context.after(() => {
    rmSync(root, { recursive: true });
  });
  mkdirSync(join(root, 'bin'));
  mkdirSync(join(root, 'cli'));
  // Stands for `pnpm run bundle`: rebuilds the same bytes.
  writeFileSync(join(root, 'cli/pnpm'), '#!/bin/sh\necho built >../bin/team.mjs\n', { mode: 0o755 });
  const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as { scripts: Record<string, string> };
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  const check = () => spawnSync('sh', ['-c', `PATH="$PWD:$PATH"; ${manifest.scripts['bundle:check'] ?? 'false'}`], { cwd: join(root, 'cli') });
  writeFileSync(join(root, 'bin/team.mjs'), 'built\n');
  git('init', '-q');
  git('add', 'bin');
  assert.equal(check().status, 0);
  git('rm', '-q', '--cached', 'bin/team.mjs');
  assert.notEqual(check().status, 0);
});
