import { resolve } from 'node:path';
import type { Git } from '../ports/git.ts';
import { exec } from './exec.ts';

export const gitCli: Git = {
  commonDir: async (cwd) => resolve(cwd, await exec('git', ['rev-parse', '--git-common-dir'], cwd)),
  worktree: (cwd) => exec('git', ['rev-parse', '--show-toplevel'], cwd),
  branch: (cwd) => exec('git', ['branch', '--show-current'], cwd),
  async commit(cwd, ref) {
    try {
      return await exec('git', ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], cwd);
    } catch {
      return;
    }
  },
  async ensureBranch(cwd, branch, base) {
    const found = await exec('git', ['branch', '--list', branch], cwd);
    if (!found) {
      await exec('git', ['branch', branch, base], cwd);
    }
  },
  async findBranch(cwd, branch) {
    const ref = `refs/heads/${branch}`;
    const head = await gitCli.commit(cwd, ref);
    if (!head) {
      return;
    }
    const checkedOutAt = await exec('git', ['for-each-ref', '--format=%(worktreepath)', ref], cwd);
    return { head, ...(checkedOutAt && { checkedOutAt }) };
  },
  async isAncestor(cwd, ancestor, commit) {
    try {
      await exec('git', ['merge-base', '--is-ancestor', ancestor, commit], cwd);
      return true;
    } catch (error) {
      if ((error as { code?: unknown }).code === 1) {
        return false;
      }
      throw error;
    }
  },
  async mergeBase(cwd, one, other) {
    try {
      return await exec('git', ['merge-base', one, other], cwd);
    } catch (error) {
      if ((error as { code?: unknown }).code === 1) {
        return;
      }
      throw error;
    }
  },
  async mergeTree(cwd, ours, theirs) {
    try {
      return await exec('git', ['merge-tree', '--write-tree', '--no-messages', ours, theirs], cwd);
    } catch (error) {
      // 1 is a conflict; anything else is a failure.
      if ((error as { code?: unknown }).code === 1) {
        return;
      }
      throw error;
    }
  },
  commitTree: (cwd, tree, parents, message) => exec('git', ['commit-tree', tree, ...parents.flatMap((parent) => ['-p', parent]), '-m', message], cwd),
  async moveBranch(cwd, branch, from, to) {
    await exec('git', ['update-ref', '-m', 'team integrate', `refs/heads/${branch}`, to, from], cwd);
  },
  async fastForward(worktree, commit) {
    await exec('git', ['merge', '--ff-only', '--quiet', commit], worktree);
  },
  async changes(worktree) {
    const status = await exec('git', ['status', '--porcelain', '--untracked-files=normal'], worktree);
    return status ? status.split('\n').map((line) => line.trim()) : [];
  },
};
