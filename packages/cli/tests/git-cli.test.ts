import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { exec } from '../adapters/exec.ts';
import { gitCli } from '../adapters/git-cli.ts';

void test('commit gives the full id of a commit, and nothing for anything else', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'team-git-'));
  try {
    const git = (...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], dir);
    await git('init', '-q');
    await git('commit', '-q', '--allow-empty', '-m', 'one');
    const head = await git('rev-parse', 'HEAD');
    assert.equal(await gitCli.commit(dir, head.slice(0, 8)), head);
    assert.equal(await gitCli.commit(dir, 'HEAD'), head);
    const tree = await git('rev-parse', 'HEAD^{tree}');
    const others = ['0'.repeat(40), 'nope', '', '--all', tree];
    const found = await Promise.all(others.map((other) => gitCli.commit(dir, other)));
    assert.deepEqual(
      found.filter((id) => id !== undefined),
      [],
    );
  } finally {
    await rm(dir, { recursive: true });
  }
});

type Clone = {
  readonly dir: string;
  readonly origin: string;
  readonly git: (cwd: string, ...args: string[]) => Promise<string>;
  /** Commits and returns the id. */
  readonly commit: (cwd: string, name: string) => Promise<string>;
  /** Where a new branch from `base` starts. */
  readonly start: (base: string) => Promise<string | undefined>;
};

/** A clone on `develop`, one commit in. */
async function onClone(work: (clone: Clone) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'team-base-'));
  const origin = join(root, 'origin');
  const dir = join(root, 'clone');
  const git: Clone['git'] = (cwd, ...args) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], cwd);
  const commit: Clone['commit'] = async (cwd, name) => {
    await git(cwd, 'commit', '-q', '--allow-empty', '-m', name);
    return git(cwd, 'rev-parse', 'HEAD');
  };
  let made = 0;
  const start: Clone['start'] = async (base) => {
    made += 1;
    const branch = `feat/${String(made)}`;
    await gitCli.ensureBranch(dir, branch, base);
    return gitCli.commit(dir, `refs/heads/${branch}`);
  };
  try {
    await git(root, 'init', '-q', '-b', 'develop', origin);
    await commit(origin, 'one');
    await git(root, 'clone', '-q', origin, dir);
    await work({ dir, origin, git, commit, start });
  } finally {
    await rm(root, { recursive: true });
  }
}

void test('a new branch starts from origin when the local base is behind, and tracks nothing', () =>
  onClone(async ({ dir, origin, git, commit, start }) => {
    const old = await git(dir, 'rev-parse', 'develop');
    const latest = await commit(origin, 'two');
    assert.equal(await start('develop'), latest);
    assert.equal(await git(dir, 'rev-parse', 'develop'), old);
    assert.equal(await git(dir, 'for-each-ref', '--format=%(upstream)', 'refs/heads/feat/1'), '');
    // A base only origin has.
    await git(origin, 'branch', 'staging');
    assert.equal(await start('staging'), latest);
  }));

void test('a new branch starts from the local base when it is ahead, origin lacks it, or there is no origin', () =>
  onClone(async ({ dir, git, commit, start }) => {
    const ahead = await commit(dir, 'mine');
    assert.equal(await start('develop'), ahead);
    await git(dir, 'branch', 'only-here');
    assert.equal(await start('only-here'), ahead);
    await git(dir, 'remote', 'remove', 'origin');
    assert.equal(await start('develop'), ahead);
  }));

void test('a diverged base and an unreachable origin make no branch; an exact start still works', () =>
  onClone(async ({ dir, origin, git, commit, start }) => {
    const theirs = await commit(origin, 'theirs');
    const mine = await commit(dir, 'mine');
    await assert.rejects(
      start('develop'),
      /develop and origin\/develop have diverged\n {2}fix: name the start: --base origin\/develop, or --base [0-9a-f]{40}/,
    );
    await git(dir, 'remote', 'set-url', 'origin', join(origin, 'gone'));
    await assert.rejects(start('develop'), /cannot fetch develop from origin: .*\n {2}fix: rerun when origin answers/);
    assert.equal(await git(dir, 'branch', '--list', 'feat/*'), '');
    assert.equal(await start('origin/develop'), theirs);
    assert.equal(await start(mine), mine);
  }));

void test('a branch that exists is reused without asking origin', () =>
  onClone(async ({ dir, origin, git, commit }) => {
    await git(dir, 'branch', 'feat/kept');
    const kept = await git(dir, 'rev-parse', 'feat/kept');
    await commit(origin, 'two');
    await git(dir, 'remote', 'set-url', 'origin', join(origin, 'gone'));
    await gitCli.ensureBranch(dir, 'feat/kept', 'develop');
    assert.equal(await git(dir, 'rev-parse', 'feat/kept'), kept);
  }));
