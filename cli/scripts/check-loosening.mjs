import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const excluded = new Set(['node_modules', '.orca', '.git', '.pnpm-store']);
const extensions = /\.(?:[cm]?[jt]sx?|jsonc?|ya?ml)$/;
const markers = new RegExp(['eslint' + '-disable', '@ts-' + '(?:ignore|nocheck|expect-error)', 'NO' + 'SONAR', '--no' + '-verify'].join('|'));
const alternateConfig = /^(?:\.eslintrc(?:\..+)?|\.eslintignore|eslint-suppressions\.json|eslint\.config\..+)$/;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (excluded.has(entry.name)) {
      return [];
    }
    if (entry.isDirectory()) {
      return files(path);
    }
    return entry.isFile() ? [path] : [];
  });
}

function focusedTests(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const findings = [];
  const focusNames = new Set(['only', 'skip', 'todo']);
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const call = node.expression;
      const property = ts.isPropertyAccessExpression(call) ? call.name.text : undefined;
      const index = ts.isElementAccessExpression(call) && ts.isStringLiteral(call.argumentExpression) ? call.argumentExpression.text : undefined;
      if (focusNames.has(property ?? index)) {
        const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
        findings.push(`${path}:${line + 1}: focused, skipped or placeholder test call`);
      }
      for (const arg of node.arguments.filter(ts.isObjectLiteralExpression)) {
        for (const member of arg.properties) {
          if (
            ts.isPropertyAssignment(member) &&
            focusNames.has(member.name.getText(file).replaceAll(/["']/g, '')) &&
            member.initializer.kind !== ts.SyntaxKind.FalseKeyword
          ) {
            const { line } = file.getLineAndCharacterOfPosition(member.getStart(file));
            findings.push(`${path}:${line + 1}: focused, skipped or placeholder test option`);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return findings;
}

/** A tracked symlink would let a relative import leave the package. */
function trackedLinks(root) {
  return execFileSync('git', ['ls-files', '-s', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((line) => line.startsWith('120000 '))
    .map((line) => `${line.slice(line.indexOf('\t') + 1)}: tracked symlink`);
}

export function inspect(root) {
  return files(root).flatMap((path) => {
    const local = relative(root, path).replaceAll('\\', '/');
    const name = local.split('/').at(-1);
    const problems = [];
    if (alternateConfig.test(name) && local !== 'eslint.config.mjs') {
      problems.push(`${local}: unexpected ESLint config or suppression file`);
    }
    if (extensions.test(name)) {
      const source = readFileSync(path, 'utf8');
      source.split('\n').forEach((line, index) => {
        if (markers.test(line)) {
          problems.push(`${local}:${index + 1}: forbidden lint/type/review bypass marker`);
        }
      });
      if (/\.(?:[cm]?[jt]sx?)$/.test(name)) {
        problems.push(...focusedTests(local, source));
      }
    }
    return problems;
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const findings = [...trackedLinks(root), ...inspect(root)];
  process.stdout.write(findings.length ? findings.join('\n') + '\n' : 'No bypass markers, focused tests, alternate ESLint configs or tracked symlinks.\n');
  process.exitCode = findings.length ? 1 : 0;
}
