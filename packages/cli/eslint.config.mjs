import { join, parse, relative } from 'node:path';
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import unusedImports from 'eslint-plugin-unused-imports';
import sonarjs from 'eslint-plugin-sonarjs';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import boundaries from 'eslint-plugin-boundaries';
import unicorn from 'eslint-plugin-unicorn';

const testFiles = ['**/*.test.*', 'tests/**'];
const toolingFiles = ['*.config.mjs', 'scripts/**'];
// The layers (README.md): each may import only the layers its policy lists.
const [domain, usecases, ports, adapters, shell, entry] = ['team-domain', 'team-usecases', 'team-ports', 'team-adapters', 'team-shell', 'team-entry'];
const layers = {
  [domain]: [],
  [usecases]: [domain],
  [ports]: [domain],
  [adapters]: [ports, domain],
  [shell]: [usecases, ports, domain],
  [entry]: [shell, adapters, ports, domain],
};
/** domain and usecases are pure: no I/O, so a use case is tested with a Snapshot alone. */
const pureFiles = ['domain/**', 'usecases/**'];

export default defineConfig(
  {
    ignores: ['node_modules/**'],
  },
  {
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  {
    files: ['**/*.{js,mjs,ts}'],
    extends: [js.configs.recommended],
    plugins: { 'unused-imports': unusedImports, sonarjs, 'import-x': importX, boundaries, unicorn },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: join(import.meta.dirname, 'tsconfig.json'), symlinks: false })],
      'boundaries/root-path': import.meta.dirname,
      'boundaries/files': [
        { category: 'test', pattern: testFiles },
        { category: entry, pattern: 'main.ts' },
        { category: domain, pattern: 'domain/**' },
        { category: usecases, pattern: 'usecases/**' },
        { category: ports, pattern: 'ports/**' },
        { category: adapters, pattern: 'adapters/**' },
        { category: shell, pattern: 'shell/**' },
        { category: 'tooling', pattern: toolingFiles },
      ],
    },
    rules: {
      'no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-console': 'error',
      'no-debugger': 'error',
      'no-warning-comments': 'error',
      'no-empty': 'error',
      'no-await-in-loop': 'error',
      eqeqeq: ['error', 'always'],
      curly: ['error', 'all'],
      complexity: ['error', 20],
      'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
      'no-restricted-properties': ['error', { object: 'process', property: 'env', message: 'Read environment variables in adapters/env.ts.' }],
      'sonarjs/cognitive-complexity': ['error', 25],
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-duplicate-string': 'error',
      'import-x/no-unresolved': 'error',
      'import-x/no-cycle': 'error',
      'import-x/no-duplicates': 'error',
      // The package stands alone: nothing outside this folder is imported, in this repository or out of it.
      // The resolver keeps symlinks, so a package under a linked node_modules still counts as inside.
      'import-x/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: import.meta.dirname,
              from: parse(import.meta.dirname).root,
              except: [relative(parse(import.meta.dirname).root, import.meta.dirname)],
            },
          ],
        },
      ],
      'import-x/no-extraneous-dependencies': ['error', { devDependencies: [...testFiles, ...toolingFiles] }],
      // A new folder needs a category above; without one the import rules below would not see its files.
      'boundaries/no-unknown-files': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            { from: { file: { categories: 'test' } }, allow: { to: { file: { categories: ['test', ...Object.keys(layers)] } } } },
            // A layer imports its own files, except usecases: one use case never imports another.
            ...Object.entries(layers).map(([category, allowed]) => ({
              from: { file: { categories: category } },
              allow: { to: { file: { categories: category === usecases ? allowed : [category, ...allowed] } } },
            })),
            { from: { file: { categories: 'tooling' } }, allow: { to: { file: { categories: 'tooling' } } } },
          ],
        },
      ],
      'unicorn/error-message': 'error',
      'unicorn/no-useless-undefined': 'error',
      'unicorn/no-nested-ternary': 'error',
      'unicorn/filename-case': ['error', { cases: { kebabCase: true } }],
    },
  },
  {
    files: ['**/*.{js,mjs,ts}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': true, 'ts-nocheck': true, 'ts-expect-error': true, 'ts-check': false }],
    },
  },
  {
    files: ['adapters/env.ts'],
    rules: { 'no-restricted-properties': 'off' },
  },
  {
    files: pureFiles,
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['node:*', '@stricli/*'], message: 'domain and usecases are pure; I/O goes through a port.' }] },
      ],
      'no-restricted-globals': ['error', { name: 'process', message: 'domain and usecases are pure; the shell passes what they need.' }],
    },
  },
  {
    files: testFiles,
    rules: {
      'sonarjs/assertions-in-tests': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.name=/^(test|it)$/] > :matches(ArrowFunctionExpression, FunctionExpression) > BlockStatement[body.length=0]',
          message: 'Tests must exercise behavior and assert a result.',
        },
        {
          selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name=/^(only|skip|todo)$/]',
          message: 'Focused and skipped tests are forbidden.',
        },
        { selector: 'Property[key.name=/^(only|skip|todo)$/][value.value!=false]', message: 'Focused and skipped tests are forbidden.' },
      ],
    },
  },
);
