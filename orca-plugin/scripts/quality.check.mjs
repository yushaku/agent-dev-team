import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspect } from './check-loosening.mjs';

function tree(t) {
  const root = mkdtempSync(join(tmpdir(), 'plugin-quality-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('owned source rejects every bypass marker', (t) => {
  const root = tree(t);
  const markers = ['eslint' + '-disable', '@ts-' + 'ignore', '@ts-' + 'nocheck', '@ts-' + 'expect-error', 'NO' + 'SONAR', '--no' + '-verify'];
  writeFileSync(join(root, 'probe.ts'), markers.map((marker) => `// ${marker}`).join('\n'));
  assert.equal(inspect(root).length, markers.length);
});

test('alternate lint configs are rejected in nested folders', (t) => {
  const root = tree(t);
  mkdirSync(join(root, 'src'));
  for (const name of ['.eslintrc.json', '.eslintignore', 'eslint-suppressions.json', 'eslint.config.js']) {
    writeFileSync(join(root, 'src', name), '{}');
  }
  writeFileSync(join(root, 'eslint.config.mjs'), 'export default []');
  assert.equal(inspect(root).length, 4);
});

test('test focus, skip and placeholders are rejected, including bracket notation and options', (t) => {
  const root = tree(t);
  writeFileSync(
    join(root, 'probe.test.mjs'),
    [
      'test.only("focus", () => {});',
      'test["skip"]("skip", () => {});',
      'test.todo("placeholder");',
      'test("reason", {skip: "pending"}, () => {});',
      'test("focused", {only: true}, () => {});',
      'test("normal", {skip: false}, () => {});',
    ].join('\n'),
  );
  assert.equal(inspect(root).length, 5);
});

test('vendor, generated and frozen fixture trees do not affect owned-source gates', (t) => {
  const root = tree(t);
  for (const dir of ['node_modules', '.orca', 'dashboard-web/vendor', 'ledger/tests/fixtures', 'ledger/tests/golden']) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, 'probe.js'), '// eslint' + '-disable');
  }
  writeFileSync(join(root, 'owned.ts'), 'export const value = 1;');
  assert.deepEqual(inspect(root), []);
});

test('ESLint rejects unsafe types, invalid imports, architecture violations and empty tests', async () => {
  const { ESLint } = await import('eslint');
  const eslint = new ESLint({ cwd: join(import.meta.dirname, '..') });
  const worker = 'ledger/cli-worker.ts';
  const probes = [
    [worker, 'export const unsafe: any = 1;', '@typescript-eslint/no-explicit-any'],
    [worker, 'Promise.resolve(1);', '@typescript-eslint/no-floating-promises'],
    [worker, 'export const value = process.env.VALUE;', 'no-restricted-properties'],
    [worker, "import { trim } from '../src/trim.ts'; export { trim };", 'boundaries/dependencies'],
    ['dashboard-web/js/md.js', "import { ESLint } from 'eslint'; export { ESLint };", 'import-x/no-extraneous-dependencies'],
    ['tests/source.test.mjs', "import { test } from 'node:test'; test('empty', () => {});", 'no-restricted-syntax'],
    [
      'tests/source.test.mjs',
      "import { test } from 'node:test'; import assert from 'node:assert/strict'; test('empty', () => { String(1); }); test('real', () => { assert.ok(true); });",
      'sonarjs/assertions-in-tests',
    ],
    ...[
      ['team/state/run.ts', '../workspace/links.ts', 'linkWorktree'],
      ['team/state/run.ts', '../agents/table.ts', 'table'],
      ['team/agents/check.ts', '../workspace/links.ts', 'linkWorktree'],
      ['team/workspace/links.ts', '../agents/table.ts', 'table'],
    ].map(([file, from, name]) => [file, `import { ${name} } from '${from}'; export { ${name} };`, 'boundaries/dependencies']),
    ['dashboard-web/js/md.js', '// eslint' + '-disable-next-line no-undef\nmissingFunction();', 'no-undef'],
  ];
  await Promise.all(
    probes.map(async ([filePath, source, rule]) => {
      const [result] = await eslint.lintText(source, { filePath });
      assert.ok(
        result.messages.some((message) => message.ruleId === rule),
        `${filePath}: expected ${rule}; got ${JSON.stringify(result.messages)}`,
      );
    }),
  );
});

test('duplicate-code gate rejects identical source files', (t) => {
  const root = tree(t);
  const source = Array.from({ length: 60 }, (_, i) => `export const item${i} = {name: "value${i}", count: ${i}, active: true};`).join('\n');
  writeFileSync(join(root, 'first.ts'), source);
  writeFileSync(join(root, 'second.ts'), source);
  const binary = fileURLToPath(new URL('run-jscpd.js', import.meta.resolve('jscpd')));
  const result = spawnSync(process.execPath, [binary, '--config', join(import.meta.dirname, '..', '.jscpd.json'), root], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Clone found/);
});
