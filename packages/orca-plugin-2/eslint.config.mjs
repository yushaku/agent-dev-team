import { join } from 'node:path';
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import unusedImports from 'eslint-plugin-unused-imports';
import sonarjs from 'eslint-plugin-sonarjs';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import unicorn from 'eslint-plugin-unicorn';

const testFiles = ['src/**/*.test.ts', 'src/**/*.node-test.ts'];

export default defineConfig(
  // dist is the bundle.
  { ignores: ['node_modules/**', '.orca/**', 'dist/**'] },
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' } },
  {
    files: ['**/*.{js,mjs,ts,tsx}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    plugins: { 'unused-imports': unusedImports, sonarjs, 'import-x': importX, unicorn },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: join(import.meta.dirname, 'tsconfig.json'), symlinks: false })],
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
      'sonarjs/cognitive-complexity': ['error', 25],
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-duplicate-string': 'error',
      'import-x/no-cycle': 'error',
      'import-x/no-duplicates': 'error',
      // Orca supplies these modules to the plugin; they are not npm packages.
      'import-x/no-unresolved': ['error', { ignore: ['^orca(/.*)?$'] }],
      'import-x/no-extraneous-dependencies': ['error', { devDependencies: [...testFiles, '*.config.mjs'] }],
      'unicorn/error-message': 'error',
      'unicorn/no-useless-undefined': 'error',
      'unicorn/no-nested-ternary': 'error',
      'unicorn/filename-case': ['error', { cases: { kebabCase: true } }],
    },
  },
  { files: ['web/**/*.js'], languageOptions: { globals: globals.browser } },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': true, 'ts-nocheck': true, 'ts-expect-error': true, 'ts-check': false }],
    },
  },
  {
    files: testFiles,
    rules: {
      // node:test runs what `test()` returns.
      '@typescript-eslint/no-floating-promises': 'off',
      'sonarjs/assertions-in-tests': 'error',
      'sonarjs/no-duplicate-string': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name=/^(only|skip|todo)$/]',
          message: 'Focused and skipped tests are forbidden.',
        },
        { selector: 'Property[key.name=/^(only|skip|todo)$/][value.value!=false]', message: 'Focused and skipped tests are forbidden.' },
      ],
    },
  },
);
