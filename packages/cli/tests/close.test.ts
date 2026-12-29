// `team close` from argv: on a fake Git for the decision, and on a real repository with a linked worktree for the move.
import assert from 'node:assert/strict';
import { access, chmod, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { exec } from '../adapters/exec.ts';
import { gitCli } from '../adapters/git-cli.ts';
import { orcaCli } from '../adapters/orca-cli.ts';
import type { ProjectConfig } from '../domain/config.ts';
import type { OrcaTask } from '../domain/snapshot.ts';
import type { Orca } from '../ports/orca.ts';
import { onFeature, type Team } from './on-feature.ts';

const branch = 'feat/f';
const removeFlag = '--remove-worktree';

const approveGate2 = async ({ team }: Team): Promise<void> => {
  await team('gate', 'open', 'gate2', '--material', 'm.md');
  await team('gate', 'resolve', 'gate2', '--approve', '--answer', 'ok');
};
const dispatched = ({ record }: Team, workspace: string) =>
  record({
    type: 'task.dispatched',
    data: { ticket: '01', role: 'builder', round: 1, attempt: 1, orca_task_id: 'task_1', dispatch_id: 'ctx_1', catalog: 'c', workspace },
  });
const closedEvents = async ({ record }: Team) => (await record()).filter(({ type }) => type === 'run.closed');

void test('nothing dispatched: the branch stays, the Run closes once', () =>
  onFeature(async (run) => {
    await approveGate2(run);
    assert.deepEqual(await run.team('close', removeFlag), {
      code: 0,
      out: `recorded run.closed #4\n${branch} stays at full-feature\nno worker worktree to remove\nnothing to do; end the turn\n`,
      err: '',
    });
    const [event] = await closedEvents(run);
    assert.deepEqual([event.actor, event.idemKey, event.runId], ['orchestrator', 'close:f', 'run_1']);
    assert.deepEqual(event.data, { merged: false, branch, commit: 'full-feature', worktree_removed: false });
    assert.deepEqual(await run.team('close'), { code: 0, out: 'no change: already recorded\nnothing to do; end the turn\n', err: '' });
    assert.equal((await closedEvents(run)).length, 1);
  }));

void test('denied before gate2 is approved; an abandoned Run closes with a reason', () =>
  onFeature(async (run) => {
    const denied = await run.team('close');
    assert.equal(denied.code, 1);
    assert.match(denied.err, /has not approved gate2 \(it is not opened\)\n {2}fix: .*--override close-before-gate2 --because/);
    await run.team('gate', 'open', 'gate2', '--material', 'm.md');
    assert.match((await run.team('close')).err, /it is open/);
    assert.deepEqual(await closedEvents(run), []);
    assert.equal((await run.team('close', '--override', 'close-before-gate2', '--because', 'abandoned')).code, 0);
    assert.deepEqual((await run.record()).at(-1)?.data, { policy: 'close-before-gate2', because: 'abandoned', command: 'close' });
  }));

void test('denied while a Task of the Run is dispatched, naming it', () => {
  const tasks: OrcaTask[] = [
    { id: 'task_1', status: 'completed', title: '01 builder' },
    { id: 'task_2', status: 'dispatched', title: '01 reviewer' },
  ];
  return onFeature(
    async (run) => {
      await approveGate2(run);
      const { code, err } = await run.team('close');
      assert.equal(code, 1);
      assert.match(err, /a worker still has task_2 \(01 reviewer\)\n {2}fix: .*--override worker-running/);
      assert.deepEqual(await closedEvents(run), []);
    },
    { orca: { tasks: () => Promise.resolve(tasks) } },
  );
});

void test('refused without a Run or without the feature branch', () =>
  onFeature(
    async (run) => {
      assert.match((await run.team('close', '--feature', 'other')).err, /feature "other" has no Run/);
      await approveGate2(run);
      assert.match((await run.team('close')).err, /feat\/f does not exist\n {2}fix: git branch feat\/f main,/);
    },
    { git: { findBranch: () => Promise.resolve(undefined) } },
  ));

const git = (cwd: string, ...args: string[]): Promise<string> =>
  exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], cwd);

/** Commits a new file; returns the commit. */
async function commit(cwd: string, name: string): Promise<string> {
  await writeFile(join(cwd, name), name);
  await git(cwd, 'add', name);
  await git(cwd, 'commit', '-q', '-m', name);
  return git(cwd, 'rev-parse', 'HEAD');
}

type Remove = Orca['removeWorktree'];
type Repo = Team & {
  readonly worker: string;
  readonly removed: { readonly path: string; readonly force: boolean }[];
  /** Replaces the fake that only keeps the calls in `removed`. */
  readonly removeWith: (remove: Remove) => void;
};

/** Gate 2 approved; the main checkout is on `main`, the worker's on `f` with one commit that `feat/f` does not have. */
const onRepo = (work: (repo: Repo) => Promise<void>, config: Partial<ProjectConfig> = {}): Promise<void> => {
  const removed: Repo['removed'] = [];
  let remove: Remove = (path, force) => {
    removed.push({ path, force });
    return Promise.resolve();
  };
  const prepare = async (dir: string) => {
    await git(dir, 'init', '-q', '-b', 'main');
    await commit(dir, 'base.txt');
  };
  return onFeature(
    async (team) => {
      const worker = join(team.dir, '.git', 'worker');
      await git(team.dir, 'worktree', 'add', '-q', '-b', 'f', worker, branch);
      await commit(worker, 'one.txt');
      await dispatched(team, worker);
      await approveGate2(team);
      const removeWith: Repo['removeWith'] = (other) => {
        remove = other;
      };
      await work({ ...team, worker, removed, removeWith });
    },
    { config, orca: { removeWorktree: (path, force) => remove(path, force) }, git: gitCli, prepare },
  );
};

void test("moves the feature branch to the worker's HEAD and leaves the main checkout alone", () =>
  onRepo(async (repo) => {
    const { dir, worker, team, removed } = repo;
    const head = await commit(worker, 'two.txt');
    const main = await git(dir, 'rev-parse', 'main');
    assert.deepEqual(await team('close'), { code: 0, out: `recorded run.closed #5\n${branch} moved to ${head}\nnothing to do; end the turn\n`, err: '' });
    assert.equal(await git(dir, 'rev-parse', branch), head);
    assert.deepEqual([await git(dir, 'rev-parse', 'HEAD'), await git(dir, 'branch', '--show-current')], [main, 'main']);
    assert.equal(await git(dir, 'status', '--porcelain'), '');
    assert.deepEqual((await closedEvents(repo))[0].data, { merged: false, branch, commit: head, worktree_removed: false });
    assert.deepEqual(removed, []);
    const again = await team('close', removeFlag);
    assert.equal(again.code, 1);
    assert.match(again.err, /already closed and kept its worktree\n {2}fix: orca worktree rm --worktree 'path:/);
  }));

void test('not a fast-forward: refused with both commits; a merge in the worker worktree lets it close', () =>
  onRepo(async (repo) => {
    const { dir, worker, team } = repo;
    const other = join(dir, '.git', 'other');
    await git(dir, 'worktree', 'add', '-q', other, branch);
    const theirs = await commit(other, 'other.txt');
    await git(dir, 'worktree', 'remove', other);
    const ours = await git(worker, 'rev-parse', 'HEAD');
    const { code, err } = await team('close', removeFlag);
    assert.equal(code, 1);
    assert.ok(err.includes(`${branch} (${theirs}) does not fast-forward to the worker worktree's HEAD (${ours})`), err);
    assert.match(err, /fix: in .*worker, git merge feat\/f \(or git rebase feat\/f\), then team close again/);
    assert.equal(await git(dir, 'rev-parse', branch), theirs);
    assert.deepEqual([await closedEvents(repo), repo.removed], [[], []]);

    await git(worker, 'merge', '-q', '--no-edit', branch);
    assert.equal((await team('close')).code, 0);
    assert.equal(await git(dir, 'rev-parse', branch), await git(worker, 'rev-parse', 'HEAD'));
  }));

void test('a branch that already has the commits stays where it is', () =>
  onRepo(async (repo) => {
    const { dir, worker, team } = repo;
    await git(dir, 'checkout', '-q', branch);
    await git(dir, 'merge', '-q', '--ff-only', 'f');
    const ahead = await commit(dir, 'later.txt');
    assert.notEqual(ahead, await git(worker, 'rev-parse', 'HEAD'));
    assert.match((await team('close')).out, new RegExp(`feat/f stays at ${ahead}`));
    assert.equal(await git(dir, 'rev-parse', branch), ahead);
  }));

void test('a feature branch checked out elsewhere is not moved under that checkout; the printed fix lets it close', () =>
  onRepo(async (repo) => {
    const { dir, worker, team } = repo;
    await git(dir, 'checkout', '-q', branch);
    const before = await git(dir, 'rev-parse', branch);
    const { code, err } = await team('close');
    assert.equal(code, 1);
    const head = await git(worker, 'rev-parse', 'HEAD');
    assert.ok(err.includes(`fix: git -C '${await realpath(dir)}' merge --ff-only ${head}, then team close again`), err);
    assert.equal(await git(dir, 'rev-parse', branch), before);
    await git(dir, 'merge', '-q', '--ff-only', head);
    assert.equal((await team('close')).code, 0);
  }));

void test('--remove-worktree: refused over uncommitted work, but untracked .team/ reports go with it', () =>
  onRepo(async (repo) => {
    const { worker, team, removed, dir } = repo;
    await mkdir(join(worker, '.team', 'f'), { recursive: true });
    await writeFile(join(worker, '.team', 'f', 'r.md'), 'report');
    await writeFile(join(worker, 'one.txt'), 'changed');
    await writeFile(join(worker, 'new.txt'), 'new');
    const before = await git(dir, 'rev-parse', branch);
    const refused = await team('close', removeFlag);
    assert.equal(refused.code, 1);
    assert.match(refused.err, /has uncommitted changes: M one\.txt, \?\? new\.txt\n {2}fix: commit or discard them there/);
    assert.deepEqual([removed, await closedEvents(repo), await git(dir, 'rev-parse', branch)], [[], [], before]);

    await git(worker, 'add', 'one.txt', 'new.txt');
    await git(worker, 'commit', '-q', '-m', 'rest');
    const done = await team('close', removeFlag);
    assert.deepEqual({ code: done.code, err: done.err }, { code: 0, err: '' });
    assert.match(done.out, /\nremoved .*worker\nnothing to do; end the turn\n$/);
    assert.deepEqual(removed, [{ path: worker, force: true }]);
    assert.equal((await closedEvents(repo))[0].data.worktree_removed, true);
  }));

void test('--remove-worktree from inside the worker worktree is refused before anything moves', () =>
  onRepo(async (repo) => {
    const { dir, worker, teamIn, removed } = repo;
    const before = await git(dir, 'rev-parse', branch);
    const { code, err } = await teamIn(worker, 'close', removeFlag);
    assert.equal(code, 1);
    assert.match(err, /runs inside the worktree it would remove: .*worker\n {2}fix: run team close from the main checkout\n/);
    assert.deepEqual([removed, await closedEvents(repo), await git(dir, 'rev-parse', branch)], [[], [], before]);
  }));

void test('a removal Orca only started records nothing; closing again finishes', () =>
  onRepo(async (repo) => {
    const { dir, worker, team } = repo;
    const orca = join(dir, '.git', 'orca');
    const answer = (result: unknown) => writeFile(orca, `#!/bin/sh\necho '${JSON.stringify({ ok: true, result })}'\n`, { mode: 0o755 });
    repo.removeWith((path, force) => orcaCli(orca).removeWorktree(path, force));
    await answer({ removed: false, removing: true, stopsCaller: true });
    const early = await team('close', removeFlag);
    assert.deepEqual({ code: early.code, out: early.out }, { code: 1, out: '' });
    assert.match(early.err, /worker is not removed yet: Orca is still removing it.*nothing was recorded/);
    assert.deepEqual(await closedEvents(repo), []);
    assert.equal(await git(dir, 'rev-parse', branch), await git(worker, 'rev-parse', 'HEAD'));

    await answer({ removed: true });
    assert.equal((await team('close', removeFlag)).code, 0);
    assert.equal((await closedEvents(repo))[0].data.worktree_removed, true);
  }));

void test('--remove-worktree on a clean worktree does not force', () =>
  onRepo(async ({ worker, team, removed }) => {
    assert.equal((await team('close', removeFlag)).code, 0);
    assert.deepEqual(removed, [{ path: worker, force: false }]);
  }));

void test('a worker worktree that is gone is denied, as its commits may be lost', () =>
  onRepo(async (repo) => {
    const { dir, worker, team } = repo;
    await git(dir, 'worktree', 'remove', worker);
    const { code, err } = await team('close');
    assert.equal(code, 1);
    assert.match(err, /worker is gone; commits that are not on feat\/f would be left behind\n/);
    assert.equal((await team('close', removeFlag, '--override', 'worker-worktree-gone', '--because', 'merged by hand')).code, 0);
    assert.equal((await closedEvents(repo))[0].data.worktree_removed, false);
  }));

void test('hooks run in the main checkout, also for a command run in the worker worktree', () =>
  onRepo(
    async ({ dir, worker, teamIn }) => {
      const scripts = join(dir, '.team', 'scripts');
      await mkdir(scripts, { recursive: true });
      await writeFile(join(scripts, 'done'), '#!/bin/sh\ncat > event.json\npwd -P > cwd\n');
      await chmod(join(scripts, 'done'), 0o755);
      const { code, err } = await teamIn(worker, 'close');
      assert.deepEqual({ code, err }, { code: 0, err: '' });
      assert.equal((await readFile(join(dir, 'cwd'), 'utf8')).trim(), await realpath(dir));
      assert.equal((JSON.parse(await readFile(join(dir, 'event.json'), 'utf8')) as { type: string }).type, 'run.closed');
      await assert.rejects(access(join(worker, 'cwd')));
    },
    { hooks: { 'run.closed': ['.team/scripts/done'] } },
  ));
