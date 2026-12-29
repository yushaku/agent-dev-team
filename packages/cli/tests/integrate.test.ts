// A passed ticket goes into the feature branch without a checkout, on a real repository.
import assert from 'node:assert/strict';
import { chmod, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { branch, commit, git, onRepo, type Repo } from './on-repo.ts';

const integratedType = 'ticket.integrated';
const overrideFlag = '--override';
const nextOf = async ({ team }: Repo) => (await team('next')).out;
const files = async ({ dir }: Repo) => (await git(dir, 'ls-tree', '--name-only', branch)).split('\n');
const tip = ({ dir }: Repo) => git(dir, 'rev-parse', branch);
const openGate2 = 'team gate open gate2 --material <delivery notes>\n';

void test('two tickets merge as their reviews pass, and the main checkout is left alone', () =>
  onRepo(['01', '02'], async (repo) => {
    const { dir, events, pass, worktree } = repo;
    const main = await git(dir, 'rev-parse', 'HEAD');
    const first = await pass('01', 'one.txt');
    assert.match(first.out, /recorded ticket\.integrated #\d+\n/);
    const before = await tip(repo);
    await pass('02', 'two.txt');
    assert.deepEqual(await files(repo), ['base.txt', 'one.txt', 'two.txt']);
    const head = await git(worktree('02'), 'rev-parse', 'HEAD');
    assert.equal(await git(dir, 'log', '-1', '--format=%P', branch), `${before} ${head}`);
    const [, second] = await events(integratedType);
    assert.deepEqual(second.data, { ticket: '02', commit: await tip(repo), head });
    assert.deepEqual([await git(dir, 'rev-parse', 'HEAD'), await git(dir, 'status', '--porcelain')], [main, '']);
    assert.equal(await nextOf(repo), openGate2);
  }));

void test('a ticket blocked by another starts from the feature branch after it is merged', () =>
  onRepo(['01', '02:01'], async (repo) => {
    const { send, submit, worktree } = repo;
    await send('builder', '01');
    await commit(worktree('01'), 'one.txt');
    await submit('builder', '01', 'implemented');
    await send('reviewer', '01');
    assert.doesNotMatch(await nextOf(repo), /builder --ticket 02/);
    await submit('reviewer', '01', 'pass');
    assert.equal(await nextOf(repo), 'team dispatch builder --ticket 02\n');
    await send('builder', '02');
    assert.equal(await git(worktree('02'), 'rev-parse', 'HEAD'), await tip(repo));
  }));

void test('a conflict records nothing: the builder merges the feature branch, the review covers its own work, then it merges', () =>
  onRepo(['01', '02'], async (repo) => {
    const { events, pass, send, submit, worktree, spec, team } = repo;
    await send('builder', '02');
    await pass('01', 'same.txt', 'one\n');
    const feature = await tip(repo);
    await commit(worktree('02'), 'same.txt', 'two\n');
    await submit('builder', '02', 'implemented');
    await send('reviewer', '02');
    const passed = await submit('reviewer', '02', 'pass');
    assert.doesNotMatch(passed.out, /integrated/);
    assert.deepEqual([(await events(integratedType)).length, await tip(repo)], [1, feature]);
    assert.equal(await nextOf(repo), 'team dispatch builder --ticket 02\n');
    const refused = await team('integrate', '--ticket', '02');
    assert.match(refused.err, /ticket 02 conflicts with the feature branch; nothing was merged\n {2}fix: team dispatch builder --ticket 02\n/);

    await send('builder', '02');
    assert.match(spec(), /conflicts with the feature branch `feat\/f`\. First `git merge feat\/f`/);
    await assert.rejects(git(worktree('02'), 'merge', 'feat/f'));
    await writeFile(join(worktree('02'), 'same.txt'), 'one\ntwo\n');
    await git(worktree('02'), 'commit', '-q', '-am', 'resolve');
    await submit('builder', '02', 'implemented');
    await send('reviewer', '02');
    const head = await git(worktree('02'), 'rev-parse', 'HEAD');
    assert.ok(spec().includes(`Range: \`${feature}..${head}\``), spec());
    await submit('reviewer', '02', 'pass');
    assert.equal(await git(repo.dir, 'show', `${branch}:same.txt`), 'one\ntwo');
    assert.equal(await nextOf(repo), openGate2);
  }));

void test('a feature branch checked out somewhere is not moved: next says so, and team integrate merges once it is free', () =>
  onRepo(['01'], async (repo) => {
    const { dir, events, pass, team } = repo;
    await git(dir, 'switch', '-q', branch);
    const feature = await tip(repo);
    await pass('01', 'one.txt');
    assert.deepEqual([await events(integratedType), await tip(repo)], [[], feature]);
    assert.match(await nextOf(repo), /^ticket 01 passed but feat\/f is checked out at .*; switch .*, then: team integrate --ticket 01\n$/);
    assert.match((await team('integrate', '--ticket', '01')).err, /feat\/f is checked out at .*\n {2}fix: .*switch --detach/);
    await git(dir, 'switch', '-q', 'main');
    assert.equal(await nextOf(repo), 'team integrate --ticket 01\n');
    const done = await team('integrate', '--ticket', '01');
    assert.match(done.out, /^recorded ticket\.integrated #\d+\n/);
    assert.equal((await events(integratedType)).length, 1);
    assert.match((await team('integrate', '--ticket', '01')).out, /^no change: already recorded\n/);
  }));

void test('a gone worktree is denied, as its commits may be lost; the override records a merge made by hand', () =>
  onRepo(['01'], async (repo) => {
    const { dir, events, pass, team, worktree } = repo;
    await git(dir, 'switch', '-q', branch);
    await pass('01', 'one.txt');
    await git(dir, 'switch', '-q', 'main');
    await rm(worktree('01'), { recursive: true });
    assert.match(await nextOf(repo), /its worktree .* is gone; merge its branch by hand, then: team integrate --ticket 01 --override/);
    const denied = await team('integrate', '--ticket', '01');
    assert.match(denied.err, /is gone; commits that are not on feat\/f would be left behind\n.*--override worker-worktree-gone --because/);
    const done = await team('integrate', '--ticket', '01', overrideFlag, 'worker-worktree-gone', '--because', 'merged by hand');
    assert.equal(done.code, 0, done.err);
    assert.deepEqual((await events(integratedType))[0].data, { ticket: '01', commit: await tip(repo), head: '' });
  }));

void test('team integrate is refused for a ticket that has not passed', () =>
  onRepo(['01'], async ({ send, team }) => {
    await send('builder', '01');
    const { code, err } = await team('integrate', '--ticket', '01');
    assert.equal(code, 1);
    assert.match(err, /ticket 01 is not waiting to be merged: .*\n {2}fix: team next lists what to do\n/);
  }));

/** A `reference-transaction` hook that rejects the moves of the feature branch: the first one only, or all of them. */
async function rejectMoves({ dir }: Repo, once: boolean): Promise<void> {
  const hook = join(dir, '.git', 'hooks', 'reference-transaction');
  const stop = once ? `[ -e "${dir}/moved" ] && exit 0; touch "${dir}/moved"; ` : '';
  await writeFile(hook, `#!/bin/sh\n[ "$1" = prepared ] && grep -q refs/heads/${branch} || exit 0\n${stop}exit 1\n`);
  await chmod(hook, 0o755);
}

void test('a branch that moved under the merge is merged again', () =>
  onRepo(['01'], async (repo) => {
    await rejectMoves(repo, true);
    const passed = await repo.pass('01', 'one.txt');
    assert.deepEqual([passed.err, (await repo.events(integratedType)).length], ['', 1]);
  }));

void test('a merge that keeps failing is reported, the report stays, and next lists it', () =>
  onRepo(['01'], async (repo) => {
    await rejectMoves(repo, false);
    const passed = await repo.pass('01', 'one.txt');
    assert.match(passed.err, /ticket 01 is not merged: .*\n {2}fix: team integrate --ticket 01\n/);
    assert.equal((await repo.events('report.submitted')).length, 2);
    assert.equal(await nextOf(repo), 'team integrate --ticket 01\n');
  }));

void test('rework after a pass is merged again', () =>
  onRepo(['01'], async (repo) => {
    const { dir, events, pass, send, submit, worktree, team } = repo;
    await pass('01', 'one.txt');
    await team('gate', 'open', 'gate2', '--material', 'm.md');
    await team('gate', 'resolve', 'gate2', '--reject', '--answer', 'more');
    await send('builder', '01');
    await commit(worktree('01'), 'more.txt');
    await submit('builder', '01', 'implemented');
    await send('reviewer', '01');
    await submit('reviewer', '01', 'pass');
    assert.equal((await events(integratedType)).length, 2);
    assert.equal(await git(dir, 'show', `${branch}:more.txt`), 'more.txt');
    assert.equal(await nextOf(repo), openGate2);
  }));

void test('closing an abandoned Run merges nothing', () =>
  onRepo(['01'], async (repo) => {
    const { dir, events, pass, team } = repo;
    await git(dir, 'switch', '-q', branch);
    await pass('01', 'one.txt');
    await git(dir, 'switch', '-q', 'main');
    const feature = await tip(repo);
    const done = await team('close', overrideFlag, 'close-before-gate2', overrideFlag, 'ticket-not-integrated', '--because', 'abandoned');
    assert.equal(done.code, 0, done.err);
    assert.equal((await events('run.closed')).length, 1);
    assert.deepEqual([await events(integratedType), await tip(repo)], [[], feature]);
  }));
