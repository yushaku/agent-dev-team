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
};
