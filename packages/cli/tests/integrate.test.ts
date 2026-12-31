// A passed ticket goes into the feature branch without a checkout, on a real repository.
import assert from 'node:assert/strict';
import { appendFile, chmod, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { gitCli } from '../adapters/git-cli.ts';
import { noopTelemetry } from '../adapters/telemetry-noop.ts';
import type { Git } from '../ports/git.ts';
import { branch, commit, git, onRepo, type Repo } from './on-repo.ts';

const integratedType = 'ticket.integrated';
const reviewerRole = 'reviewer';
const dispatchedType = 'task.dispatched';
const overrideFlag = '--override';
const nextOf = async ({ team }: Repo) => (await team('next')).out;
const files = async ({ dir }: Repo) => (await git(dir, 'ls-tree', '--name-only', branch)).split('\n');
const tip = ({ dir }: Repo) => git(dir, 'rev-parse', branch);
const integrateFirst = ({ team }: Repo) => team('integrate', '--ticket', '01');
const integrateOne = 'team integrate --ticket 01 --feature f\n';
const submitted = 'report.submitted';
const openGate2 = 'team gate open gate2 --feature f --material <delivery notes>\n';

/** Git as within one second, or with fixed dates: the same merge is the same commit again. */
function sameMerges(): { git: Git } {
  const made = new Map<string, Promise<string>>();
  const commitTree: Git['commitTree'] = (cwd, tree, parents, message) => {
    const key = [tree, ...parents, message].join(' ');
    const commit = made.get(key) ?? gitCli.commitTree(cwd, tree, parents, message);
    made.set(key, commit);
    return commit;
  };
  return { git: { ...gitCli, commitTree } };
}

void test('two tickets merge as their reviews pass, and the main checkout is left alone', () =>
  onRepo(['01', '02'], async (repo) => {
    const { dir, events, pass, worktree } = repo;
    const main = await git(dir, 'rev-parse', 'HEAD');
    // As `init-team` leaves a project, so the status below hides the untracked store and nothing staged.
    await appendFile(join(dir, '.git', 'info', 'exclude'), '/.team/\n');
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
    await send(reviewerRole, '01');
    assert.doesNotMatch(await nextOf(repo), /builder --ticket 02/);
    await submit(reviewerRole, '01', 'pass');
    assert.equal(await nextOf(repo), 'team dispatch builder --ticket 02 --feature f\n');
    await send('builder', '02');
    assert.equal(await git(worktree('02'), 'rev-parse', 'HEAD'), await tip(repo));
  }));

void test('the next ticket goes on in the worktree and sessions of the one merged before it', () =>
  onRepo(['01', '02:01'], async (repo) => {
    const { events, pass, send, submit, spec, worktree } = repo;
    await pass('01', 'one.txt');
    const lane = worktree('01');
    const { out } = await send('builder', '02');
    assert.ok(out.includes(`in ${lane}, where ticket 01 finished, moved to ${branch}\n`), out);
    assert.match(out, /^in the session of ctx_of_task_1, the last builder there/m);
    assert.equal(worktree('02'), lane);
    assert.equal(await git(lane, 'rev-parse', 'HEAD'), await tip(repo));
    const started = (await events(dispatchedType)).at(-1)?.data;
    assert.deepEqual([started?.workspace, started?.start_commit, started?.follow_up_of], [lane, await tip(repo), 'ctx_of_task_1']);
    // Another ticket: the worker reads it in full.
    assert.match(spec(), /Read it in full/);
    await commit(lane, 'two.txt');
    await submit('builder', '02', 'implemented');
    // Ticket 02's commits there are not later work of ticket 01.
    assert.equal(await nextOf(repo), 'team dispatch reviewer --ticket 02 --feature f\n');
    await send(reviewerRole, '02');
    assert.equal((await events(dispatchedType)).at(-1)?.data.follow_up_of, 'ctx_of_task_2');
    assert.match(spec(), /Range: `[0-9a-f]+\.\.[0-9a-f]+`/);
    await submit(reviewerRole, '02', 'pass');
    assert.deepEqual(await files(repo), ['base.txt', 'one.txt', 'two.txt']);
    assert.equal(await nextOf(repo), openGate2);
  }));

void test('a new worktree when the merged one is not free: uncommitted work, or a ticket already going on there', () =>
  onRepo(['01', '02:01', '03:01', '04:01'], async (repo) => {
    const { pass, send, worktree } = repo;
    await pass('01', 'one.txt');
    await writeFile(join(worktree('01'), 'scratch.txt'), 'left behind');
    await send('builder', '02');
    assert.notEqual(worktree('02'), worktree('01'));
    await rm(join(worktree('01'), 'scratch.txt'));
    await send('builder', '03');
    assert.equal(worktree('03'), worktree('01'));
    await send('builder', '04');
    assert.deepEqual(new Set([worktree('02'), worktree('03'), worktree('04')]).size, 3);
  }));

void test('a conflict records nothing: the builder merges the feature branch, the review covers its own work, then it merges', () =>
  onRepo(['01', '02'], async (repo) => {
    const { events, pass, send, submit, worktree, spec, team } = repo;
    await send('builder', '02');
    await pass('01', 'same.txt', 'one\n');
    const feature = await tip(repo);
    await commit(worktree('02'), 'same.txt', 'two\n');
    await submit('builder', '02', 'implemented');
    await send(reviewerRole, '02');
    const passed = await submit(reviewerRole, '02', 'pass');
    assert.doesNotMatch(passed.out, /integrated/);
    assert.deepEqual([(await events(integratedType)).length, await tip(repo)], [1, feature]);
    assert.equal(await nextOf(repo), 'team dispatch builder --ticket 02 --feature f\n');
    const refused = await team('integrate', '--ticket', '02');
    assert.match(refused.err, /ticket 02 conflicts with the feature branch; nothing was merged\n {2}fix: team dispatch builder --ticket 02 --feature f\n/);

    await send('builder', '02');
    assert.match(spec(), /conflicts with the feature branch `feat\/f`\. First `git merge feat\/f`/);
    await assert.rejects(git(worktree('02'), 'merge', 'feat/f'));
    await writeFile(join(worktree('02'), 'same.txt'), 'one\ntwo\n');
    await git(worktree('02'), 'commit', '-q', '-am', 'resolve');
    await submit('builder', '02', 'implemented');
    await send(reviewerRole, '02');
    const head = await git(worktree('02'), 'rev-parse', 'HEAD');
    assert.ok(spec().includes(`Range: \`${feature}..${head}\``), spec());
    await submit(reviewerRole, '02', 'pass');
    assert.equal(await git(repo.dir, 'show', `${branch}:same.txt`), 'one\ntwo');
    assert.equal(await nextOf(repo), openGate2);
  }));

void test('a feature branch checked out somewhere is not moved: next says so, and team integrate merges once it is free', () =>
  onRepo(['01'], async (repo) => {
    const { dir, events, pass } = repo;
    await git(dir, 'switch', '-q', branch);
    const feature = await tip(repo);
    await pass('01', 'one.txt');
    assert.deepEqual([await events(integratedType), await tip(repo)], [[], feature]);
    assert.match(await nextOf(repo), /^ticket 01 passed but feat\/f is checked out at .*; switch .*, then: team integrate --ticket 01 --feature f\n$/);
    assert.match((await integrateFirst(repo)).err, /feat\/f is checked out at .*\n {2}fix: .*switch --detach/);
    await git(dir, 'switch', '-q', 'main');
    assert.equal(await nextOf(repo), integrateOne);
    const done = await integrateFirst(repo);
    assert.match(done.out, /^recorded ticket\.integrated #\d+\n/);
    assert.equal((await events(integratedType)).length, 1);
    assert.match((await integrateFirst(repo)).out, /^no change: already recorded\n/);
  }));

void test('a delayed merge takes the commit that passed, and lists what the worktree got since', () =>
  onRepo(['01'], async (repo) => {
    const { dir, events, pass, approveGate2, team, worktree } = repo;
    await git(dir, 'switch', '-q', branch);
    await pass('01', 'one.txt');
    const passed = await git(worktree('01'), 'rev-parse', 'HEAD');
    await commit(worktree('01'), 'after-review.txt');
    await git(dir, 'switch', '-q', 'main');
    assert.equal((await integrateFirst(repo)).code, 0);
    assert.deepEqual(await files(repo), ['base.txt', 'one.txt']);
    assert.equal((await events(integratedType))[0].data.head, passed);
    const next = await nextOf(repo);
    assert.match(
      next,
      /^ticket 01 has commits after the ones that passed, in .*: have them reviewed \(team dispatch builder --ticket 01 --feature f\), or drop them\n/,
    );
    assert.ok(next.endsWith(openGate2), next);
    await approveGate2();
    assert.match((await team('close')).err, /of ticket 01 has commits that are not in feat\/f/);
  }));

void test('a branch moved back past a merge: close refuses, also with the worktree gone, and integrate merges again', () =>
  onRepo(
    ['01'],
    async (repo) => {
      const { dir, events, pass, approveGate2, team, worktree } = repo;
      const base = await tip(repo);
      await pass('01', 'one.txt');
      await approveGate2();
      await rm(worktree('01'), { recursive: true });
      await git(dir, 'worktree', 'prune');
      await git(dir, 'update-ref', `refs/heads/${branch}`, base);
      const denied = await team('close');
      assert.equal(denied.code, 1);
      assert.match(denied.err, /ticket 01 passed but is not in feat\/f\n {2}fix: team integrate --ticket 01 --feature f/);
      assert.equal(await nextOf(repo), integrateOne);
      const merged = await integrateFirst(repo);
      assert.match(merged.out, /^recorded ticket\.integrated #\d+\n/);
      assert.deepEqual([await files(repo), (await events(integratedType)).length], [['base.txt', 'one.txt'], 2]);
      assert.equal((await team('close')).code, 0);
    },
    {},
    sameMerges(),
  ));

void test('a blocked ticket is not started while its blocker waits for its merge', () =>
  onRepo(['01', '02:01'], async (repo) => {
    const { dir, events, pass, team, worktree } = repo;
    await git(dir, 'switch', '-q', branch);
    await pass('01', 'one.txt');
    const tasks = (await events(dispatchedType)).length;
    const early = await team('dispatch', 'builder', '--ticket', '02');
    assert.equal(early.code, 1);
    assert.match(early.err, /ticket 02 is blocked by tickets that have not passed and merged: 01\n/);
    assert.equal((await events(dispatchedType)).length, tasks);
    assert.throws(() => worktree('02'));
    // A reviewer's worktree would be the builder's later.
    assert.equal((await team('dispatch', reviewerRole, '--ticket', '02')).code, 1);
    assert.equal((await events(dispatchedType)).length, tasks);
    assert.throws(() => worktree('02'));
  }));

void test('a worktree Git cannot check against the branch is listed by path, and its sibling still submits', () =>
  onRepo(['01', '02'], async (repo) => {
    const { events, pass, send, worktree } = repo;
    await send('builder', '01');
    const path = worktree('01');
    await rm(path, { recursive: true });
    await git(repo.dir, 'init', '-q', path);
    await git(path, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'alien');
    const done = await pass('02', 'two.txt');
    assert.equal(done.err, '');
    assert.equal((await events(integratedType)).length, 1);
    const next = await nextOf(repo);
    assert.ok(next.includes(`ticket 01: Git cannot read its worktree ${path} (`), next);
  }));

void test('a worktree with a broken .git pointer is listed by path, and its sibling still submits', () =>
  onRepo(['01', '02'], async (repo) => {
    const { events, pass, send, worktree } = repo;
    await send('builder', '01');
    const path = worktree('01');
    await writeFile(join(path, '.git'), 'gitdir: /nonexistent\n');
    const done = await pass('02', 'two.txt');
    assert.equal(done.err, '');
    assert.equal((await events(integratedType)).length, 1);
    const next = await nextOf(repo);
    assert.ok(next.includes(`ticket 01: Git cannot read its worktree ${path} (HEAD cannot be read)`), next);
  }));

void test('a new review round on the same commit is recorded as merged again', () =>
  onRepo(['01'], async (repo) => {
    const { events, pass, send, submit } = repo;
    await pass('01', 'one.txt');
    await send('builder', '01');
    await submit('builder', '01', 'implemented');
    await send(reviewerRole, '01');
    const done = await submit(reviewerRole, '01', 'pass');
    assert.match(done.out, /recorded ticket\.integrated #\d+\n/);
    assert.equal((await events(integratedType)).length, 2);
    assert.equal(await nextOf(repo), openGate2);
  }));

/** Puts the ticket's worktree on a history that shares nothing with the feature branch. */
async function unrelated({ worktree }: Repo, ticket: string): Promise<void> {
  await git(worktree(ticket), 'switch', '-q', '--orphan', `orphan-${ticket}`);
  await commit(worktree(ticket), 'orphan.txt');
}

void test("one ticket's broken history stops neither its sibling's submit nor next", () =>
  onRepo(['01', '02'], async (repo) => {
    const { events, pass, send, submit } = repo;
    await send('builder', '01');
    await unrelated(repo, '01');
    const done = await pass('02', 'two.txt');
    assert.equal(done.err, '');
    assert.equal((await events(integratedType)).length, 1);
    await submit('builder', '01', 'implemented');
    assert.match(
      await nextOf(repo),
      /^ticket 01: Git cannot compare it with feat\/f \(.*unrelated histories.*\); repair .*\nteam dispatch reviewer --ticket 01 --feature f\n$/,
    );
  }));

void test('a passed commit Git cannot merge is listed with its recovery, and the submit stands', () =>
  onRepo(['01'], async (repo) => {
    const { events, send, submit } = repo;
    await send('builder', '01');
    await unrelated(repo, '01');
    await submit('builder', '01', 'implemented');
    await send(reviewerRole, '01');
    const passed = await submit(reviewerRole, '01', 'pass');
    assert.equal(passed.err, '');
    assert.deepEqual([(await events(submitted)).length, (await events(integratedType)).length], [2, 0]);
    assert.match(await nextOf(repo), /^ticket 01 passed but Git cannot merge it \(.*unrelated histories.*\); repair/);
    assert.match((await integrateFirst(repo)).err, /Git cannot merge ticket 01: .*unrelated/);
  }));

const traced = { telemetry: { ...noopTelemetry, traceId: () => 'trace-1' } };

void test('a traced submit puts its trace id on the report and on the merge', () =>
  onRepo(
    ['01'],
    async ({ events, pass }) => {
      await pass('01', 'one.txt');
      const recorded = [...(await events(submitted)), ...(await events(integratedType))];
      assert.deepEqual(
        recorded.map(({ traceId }) => traceId),
        ['trace-1', 'trace-1', 'trace-1'],
      );
    },
    {},
    traced,
  ));

void test('team integrate is refused for a ticket that has not passed', () =>
  onRepo(['01'], async (repo) => {
    await repo.send('builder', '01');
    const { code, err } = await integrateFirst(repo);
    assert.equal(code, 1);
    assert.match(err, /ticket 01 is not waiting to be merged: .*\n {2}fix: team next --feature f lists what to do\n/);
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
    assert.match(passed.err, /ticket 01 is not merged: .*\n {2}fix: team integrate --ticket 01 --feature f\n/);
    assert.equal((await repo.events(submitted)).length, 2);
    assert.equal(await nextOf(repo), integrateOne);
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
    await send(reviewerRole, '01');
    await submit(reviewerRole, '01', 'pass');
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
