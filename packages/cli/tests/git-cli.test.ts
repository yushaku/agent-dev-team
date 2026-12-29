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
