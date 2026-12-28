import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { commands } from '../commands/registry.ts';
import type { Command } from '../commands/types.ts';
import { scratch, team } from './fixture.ts';

const run = (args: string[], at = scratch(), bin = team) => spawnSync(bin, args, { cwd: at.repo, env: at.vars, encoding: 'utf8' });

function declarationProblems(list: Command[]) {
  return list.flatMap((c) => [
    ...(c.summary ? [] : [`${c.name}: no summary`]),
    ...(c.example.startsWith(`team ${c.name} `) ? [] : [`${c.name}: no example`]),
    ...(c.refusals.length > 0 ? [] : [`${c.name}: no refusals`]),
    ...c.forms.flatMap((f) => Object.entries(f.flags).flatMap(([flag, spec]) => (spec.help ? [] : [`${c.name} --${flag}: no help`]))),
  ]);
}

void test('every ported command declares a summary, flag help, refusals and an example', () => {
  assert.deepEqual(declarationProblems(commands), []);
});

void test('a declaration without summary, flag help or example is reported', () => {
  const bad: Command = {
    name: 'bad',
    summary: '',
    example: '',
    refusals: ['x'],
    forms: [{ args: '', summary: '', flags: { a: { value: 'A', help: '' } } }],
    run: () => {
      /* declaration only */
    },
  };
  assert.deepEqual(declarationProblems([bad]), ['bad: no summary', 'bad: no example', 'bad --a: no help']);
});

void test('team --help lists ported and legacy commands, one line each', () => {
  const { status, stdout } = run(['--help']);
  assert.equal(status, 0);
  const listed = stdout.split('\n').flatMap((l) => /^ {2}([a-z-]+)(?: |$)/.exec(l)?.[1] ?? []);
  const all =
    'init spec task dispatch start review fix rereview precheck accept gate status board read close retry pr-preflight verify solo submit agents whoami';
  assert.deepEqual(listed.toSorted(), all.split(' ').toSorted());
  assert.match(stdout, /\$TEAM_FEATURE, else the feature whose workspace/);
});

void test('team gate --help shows flags, refusals and an example', () => {
  const { status, stdout } = run(['gate', '--help']);
  assert.equal(status, 0);
  for (const part of ['--material PATH', '--answer TEXT', 'Refused:', 'Example:', 'team gate open gate1']) {
    assert.ok(stdout.includes(part), part);
  }
});

void test('a legacy command --help prints its own block, spec with the spec flags', () => {
  const { status, stdout } = run(['spec', '--help']);
  assert.equal(status, 0);
  assert.match(stdout, /spec \[feature\] <role>[\s\S]*--catalog ALIAS/);
  assert.doesNotMatch(stdout, /rereview/);
});

void test('an unported command runs the legacy script with the same argv and exit code', () => {
  const { status, stderr } = run(['agents', 'bogus value']);
  assert.equal(status, 1);
  assert.equal(stderr, 'team: agents: unknown bogus value\n');
});

void test('an unknown command is refused with the command list and never reaches legacy', () => {
  const { status, stderr } = run(['bogus']);
  assert.equal(status, 2);
  assert.match(stderr, /^team: unknown command bogus\n[\s\S]*\n {2}gate /);
  assert.doesNotMatch(stderr, /Spec flags:/);
});

void test('the shim works through a symlink on PATH', () => {
  const at = scratch();
  const link = join(at.repo, 'team-link');
  symlinkSync(team, link);
  assert.equal(run(['--help'], at, link).status, 0);
});
