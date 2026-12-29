// Where a command runs, worked out on every call: no session state, nothing to bind first.
import { dirname, join } from 'node:path';
import type { Deps } from './deps.ts';

export type Context = {
  readonly worktree: string;
  /** Where `.team/config.yaml` is: git does not track `.team/`, so a linked worktree has no copy. */
  readonly mainCheckout: string;
  readonly storePath: string;
  readonly branch: string;
  readonly feature: string;
};

/** Feature: the flag, then TEAM_FEATURE, then the branch topic (`feat/x` → `x`). */
export async function resolveContext(deps: Deps, feature: string | undefined): Promise<Context> {
  const [worktree, commonDir, branch] = await Promise.all([deps.git.worktree(deps.cwd), deps.git.commonDir(deps.cwd), deps.git.branch(deps.cwd)]);
  return {
    worktree,
    mainCheckout: dirname(commonDir),
    storePath: join(commonDir, 'team', 'team.db'),
    branch,
    feature: feature ?? deps.featureFromEnv ?? (branch.split('/').pop() || branch),
  };
}
