// Where a command runs, worked out on every call: no session state, nothing to bind first.
import { join } from 'node:path';
import type { Deps } from './deps.ts';

export type Context = {
  readonly worktree: string;
  readonly storePath: string;
  readonly branch: string;
  readonly feature: string;
  /** '-' until the feature has an Orca Run. */
  readonly runId: string;
};

/** Feature: the flag, then TEAM_FEATURE, then the branch topic (`feat/x` → `x`). */
export async function resolveContext(deps: Deps, feature: string | undefined): Promise<Context> {
  const [worktree, commonDir, branch] = await Promise.all([deps.git.worktree(deps.cwd), deps.git.commonDir(deps.cwd), deps.git.branch(deps.cwd)]);
  const runId = (await deps.orca.runFor(worktree)) ?? '-';
  return {
    worktree,
    storePath: join(commonDir, 'team', 'team.db'),
    branch,
    feature: feature ?? deps.featureFromEnv ?? (branch.split('/').pop() || branch),
    runId,
  };
}
