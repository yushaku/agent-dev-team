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

const testFiles = ['**/*.test.*', 'tests/**', 'ledger/tests/**', 'team/tests/**', 'scripts/*.check.mjs'];
const toolingFiles = ['scripts/**', '*.config.mjs'];
const teamCommand = 'team-command';
const teamModule = 'team-module';
const teamWorkspace = 'team-workspace';
const teamAgents = 'team-agents';
const teamRecords = 'team-records';
const teamReport = 'team-report';
const teamModules = [teamModule, teamWorkspace, teamAgents, teamRecords, teamReport];
/** A module imports itself and the shared ones (state, orca, config), never another module. */
const moduleImports = (category) => ({
  from: { file: { categories: category } },
  allow: { to: { file: { categories: [...new Set([category, teamModule, 'ledger'])] } } },
});

export default defineConfig(
  {
    ignores: ['.orca/**', 'node_modules/**', 'dashboard-web/vendor/**', 'ledger/tests/fixtures/**', 'ledger/tests/golden/**'],
  },
  {
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  {
    files: ['**/*.{js,mjs,ts}'],
    extends: [js.configs.recommended],
    plugins: { 'unused-imports': unusedImports, sonarjs, 'import-x': importX, boundaries, unicorn },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: './tsconfig.json' })],
      'import-x/core-modules': ['orca', 'orca/worker', 'orca/testing'],
      'boundaries/files': [
        { category: 'test', pattern: testFiles },
        { category: 'panel', pattern: 'dashboard-web/**' },
        { category: 'worker', pattern: 'src/**' },
        { category: 'ledger', pattern: 'ledger/**' },
        { category: 'team-entry', pattern: 'team/main.ts' },
        { category: teamCommand, pattern: 'team/commands/**' },
        { category: teamModule, pattern: ['team/state/**', 'team/orca/**', 'team/config/**'] },
        { category: teamWorkspace, pattern: 'team/workspace/**' },
        { category: teamAgents, pattern: 'team/agents/**' },
        { category: teamRecords, pattern: 'team/records/**' },
        { category: teamReport, pattern: 'team/report/**' },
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
      'no-restricted-properties': ['error', { object: 'process', property: 'env', message: 'Read environment variables through the config module.' }],
      'sonarjs/cognitive-complexity': ['error', 25],
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-duplicate-string': 'error',
      'import-x/no-unresolved': 'error',
      'import-x/no-cycle': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/no-extraneous-dependencies': ['error', { devDependencies: [...testFiles, ...toolingFiles] }],
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { file: { categories: 'test' } },
              allow: { to: { file: { categories: ['test', 'panel', 'worker', 'ledger', teamCommand, ...teamModules] } } },
            },
            { from: { file: { categories: 'team-entry' } }, allow: { to: { file: { categories: [teamCommand, ...teamModules] } } } },
            {
              from: { file: { categories: teamCommand } },
              allow: { to: { file: { categories: [teamCommand, ...teamModules, 'ledger'] } } },
            },
            // Modules never import commands. A new module (records, report, ...) is its own category.
            ...teamModules.map((category) => moduleImports(category)),
            { from: { file: { categories: 'panel' } }, allow: { to: { file: { categories: 'panel' } } } },
            { from: { file: { categories: 'worker' } }, allow: { to: { file: { categories: ['worker', 'ledger'] } } } },
            { from: { file: { categories: 'ledger' } }, allow: { to: { file: { categories: 'ledger' } } } },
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
    ignores: ['dashboard-web/**'],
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
    files: ['dashboard-web/**/*.js'],
    languageOptions: { globals: { ...globals.browser, orca: 'readonly' } },
  },
  {
    files: ['ledger/config.ts', 'team/config/env.ts'],
    rules: { 'no-restricted-properties': 'off' },
  },
  {
    files: ['src/charts.test.mjs'],
    languageOptions: { globals: { document: 'readonly' } },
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
