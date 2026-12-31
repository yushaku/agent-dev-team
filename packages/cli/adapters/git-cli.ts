import { resolve } from 'node:path';
import type { Git } from '../ports/git.ts';
import { exec } from './exec.ts';

/** Whether origin has the branch now; asked over the network. */
async function originHas(cwd: string, branch: string): Promise<boolean> {
  try {
    await exec('git', ['ls-remote', '--exit-code', 'origin', `refs/heads/${branch}`], cwd);
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === 2) {
      return false;
    }
    throw error;
  }
}

/** origin's commit of the branch, fetched now; undefined when origin does not have it. */
async function fetched(cwd: string, branch: string): Promise<string | undefined> {
  const ref = `refs/remotes/origin/${branch}`;
  try {
    if (!(await originHas(cwd, branch))) {
      return;
    }
    await exec('git', ['fetch', '--quiet', 'origin', `+refs/heads/${branch}:${ref}`], cwd);
  } catch (error) {
    const why = (error as Error).message.trim().replaceAll(/\s+/g, ' ');
    throw new Error(`cannot fetch ${branch} from origin: ${why}\n  fix: rerun when origin answers, or start from what is here with --base origin/${branch}`, {
      cause: error,
    });
  }
  return gitCli.commit(cwd, ref);
}

/** The commit a new branch starts at. A base branch is compared with origin first: the local one may be behind. */
async function startOf(cwd: string, base: string): Promise<string> {
  const local = await gitCli.commit(cwd, `refs/heads/${base}`);
  const other = local ? undefined : await gitCli.commit(cwd, base);
  if (other) {
    // A commit, a tag or `origin/<branch>`: the caller chose the exact start.
    return other;
  }
  const remotes = await exec('git', ['remote'], cwd);
  const remote = remotes.split('\n').includes('origin') ? await fetched(cwd, base) : undefined;
  if (!remote) {
    return local ?? base;
  }
  if (!local || (await gitCli.isAncestor(cwd, local, remote))) {
    return remote;
  }
  if (await gitCli.isAncestor(cwd, remote, local)) {
    return local;
  }
  throw new Error(`${base} and origin/${base} have diverged\n  fix: name the start: --base origin/${base}, or --base ${local} for the local one`);
}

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
      await exec('git', ['branch', '--no-track', branch, await startOf(cwd, base)], cwd);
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
