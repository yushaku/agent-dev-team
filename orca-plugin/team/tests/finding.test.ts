import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { scratchRun } from './fixture.ts';

const FINDING = 'finding';
const TASK = '--task';
const AXIS = '--axis';
const SEVERITY = '--severity';
const LOCATION = '--location';
const BUILD = 'task_b';
const REVIEW = 'task_r';
const RE_REVIEW = 'task_rr';
const RETRO = 'task_o';
const P1 = 'P1';
const EVIDENCE = '--evidence';

/** A Run with a Builder Task and a Reviewer Task. */
function reviewed() {
  const at = scratchRun();
  const file = join(at.feature, 'run.json');
  const task = (role: string, kind: string) => ({
    spec: 's',
    role,
    dispatches: [],
    kind,
    round: null,
    cause: null,
    target: null,
    routing: null,
    refs: [],
    output: 'o',
    ticket: null,
    goal: null,
  });
  const tasks = {
    [BUILD]: task('builder', 'build'),
    [REVIEW]: task('reviewer', 'review'),
    [RE_REVIEW]: task('reviewer', 're-review'),
    [RETRO]: task('reviewer', 'other'),
  };
  writeFileSync(file, JSON.stringify({ ...at.state(), tasks }));
  const dir = join(at.feature, 'findings');
  const records = () =>
    existsSync(dir)
      ? readdirSync(dir)
          .toSorted()
          .map((f) => readFileSync(join(dir, f), 'utf8'))
      : [];
  const add = (axis: string, text = 'broken') => at.ok([FINDING, 'add', TASK, REVIEW, AXIS, axis, SEVERITY, 'must', LOCATION, 'a.ts:3', text]);
  /** Refused, and no record changed. */
  const refused = (args: string[], message: RegExp) => {
    const before = records();
    at.refused([FINDING, ...args], message);
    assert.deepEqual(records(), before, args.join(' '));
  };
  const record = (id: string) => JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')) as Record<string, unknown>;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: at.repo, env: at.vars, encoding: 'utf8' }).trim();
  return { ...at, add, refused, record, git };
}

void test('add gives S and P IDs per axis, one record each, and list filters them', () => {
  const at = reviewed();
  assert.deepEqual([at.add('standards'), at.add('spec', 'two\nlines'), at.add('standards')], ['S1', 'P1', 'S2']);
  assert.equal(at.record('S1').status, 'open');
  assert.equal(at.ok([FINDING, 'list', TASK, REVIEW, '--status', 'open']).split('\n')[0], `P1\topen\tmust\t${REVIEW}\ta.ts:3\ttwo lines`);
  assert.equal(at.ok([FINDING, 'list', '--status', 'resolved']), '');
});

void test('add refuses a missing field and a Task that is not a review', () => {
  const at = reviewed();
  const good: Record<string, string | undefined> = { [TASK]: REVIEW, [AXIS]: 'spec', [SEVERITY]: 'should', [LOCATION]: 'a:1' };
  const args = (change: Record<string, string | undefined>) => Object.entries({ ...good, ...change }).flatMap(([k, v]) => (v === undefined ? [] : [k, v]));
  for (const flag of Object.keys(good)) {
    at.refused(['add', ...args({ [flag]: undefined }), 't'], new RegExp(`finding add: ${flag} .*required`));
  }
  at.refused(['add', ...args({ [AXIS]: 'style' }), 't'], /--axis standards\|spec required/);
  at.refused(['add', ...args({ [SEVERITY]: 'nit' }), 't'], /--severity must\|should required/);
  at.refused(['add', ...args({ [LOCATION]: 'a.ts' }), 't'], /--location <file:line> required/);
  at.refused(['add', ...args({ [TASK]: BUILD }), 't'], /task_b is not a review/);
  at.refused(['add', ...args({ [TASK]: 'task_9' }), 't'], /task_9 is not a review/);
  at.refused(['add', ...args({ [TASK]: RETRO }), 't'], /task_o is not a review/);
  assert.equal(at.ok([FINDING, 'add', ...args({ [TASK]: RE_REVIEW }), 't']), P1);
  at.refused(['add', ...args({})], /text required/);
  at.refused(['add', ...args({}), ' '], /text required/);
  at.refused(['list', '--status', 'closed'], /unknown --status closed/);
  at.refused(['list', TASK, BUILD], /task_b is not a review/);
});

void test('answer then verify moves a finding open -> answered -> open -> answered -> resolved', () => {
  const at = reviewed();
  at.add('spec');
  const sha = at.git('rev-parse', 'HEAD');
  at.ok([FINDING, 'answer', P1, '--commit', sha.slice(0, 8)]);
  assert.deepEqual([at.record(P1).status, at.record(P1).answer], ['answered', { commit: sha }]);
  at.ok([FINDING, 'verify', P1, 'open', EVIDENCE, 'still fails']);
  assert.equal(at.record(P1).status, 'open');
  at.ok([FINDING, 'answer', P1, '--reject', 'by design']);
  assert.deepEqual(at.record(P1).answer, { rejected: 'by design' });
  at.ok([FINDING, 'verify', P1, 'resolved', EVIDENCE, 'agreed']);
  assert.deepEqual([at.record(P1).status, at.record(P1).evidence], ['resolved', 'agreed']);
});

void test('answer and verify refuse an unknown ID, a commit off the branch, a wrong status and no evidence', () => {
  const at = reviewed();
  at.add('spec');
  const off = at.git('commit-tree', '-m', 'off', 'HEAD^{tree}');
  at.refused(['answer', 'P9', '--reject', 'x'], /no finding P9/);
  at.refused(['answer', '../P1', '--reject', 'x'], /no finding/);
  at.refused(['answer', P1, '--commit', off], /is not a commit in main/);
  at.refused(['answer', P1, '--commit', 'nope'], /is not a commit in main/);
  at.refused(['answer', P1], /--commit <sha> or --reject/);
  at.refused(['answer', P1, '--commit', 'HEAD', '--reject', 'x'], /--commit <sha> or --reject/);
  at.refused(['answer', P1, '--reject', ' '], /empty --reject/);
  at.refused(['verify', P1, 'resolved', EVIDENCE, 'x'], /P1 is open, not answered/);
  at.ok([FINDING, 'answer', P1, '--reject', 'x']);
  at.refused(['answer', P1, '--reject', 'y'], /P1 is answered, not open/);
  at.refused(['verify', P1, 'done', EVIDENCE, 'x'], /resolved\|open required/);
  at.refused(['verify', P1, 'resolved'], /--evidence .*required/);
  at.refused(['verify', P1, 'resolved', EVIDENCE, ' '], /--evidence .*required/);
});

void test('a tag named like the branch does not put a commit on it, and init still records the branch', () => {
  const at = reviewed();
  at.add('spec');
  const off = at.git('commit-tree', '-m', 'off', 'HEAD^{tree}');
  at.git('tag', 'main', off);
  at.refused(['answer', P1, '--commit', off], /is not a commit in main/);
  assert.equal(at.record(P1).status, 'open');
  at.ok([FINDING, 'answer', P1, '--commit', 'refs/heads/main']);
  at.ok(['init', 'y', '--objective', 'o', '--here']);
  const run = JSON.parse(readFileSync(join(at.repo, '.team/y/run.json'), 'utf8')) as { workspace: { branch: string } };
  assert.equal(run.workspace.branch, 'main');
});
