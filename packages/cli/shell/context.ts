// Where a command runs and which feature it is about, worked out on every call: no session state, nothing to bind first.
import { dirname, join } from 'node:path';
import { startRun } from '../domain/next.ts';
import type { EventStore, RecordedRun } from '../ports/event-store.ts';
import type { Deps } from './deps.ts';

type Place = {
  readonly worktree: string;
  /** Where `.team/config.yaml` is: git does not track `.team/`, so a linked worktree has no copy. */
  readonly mainCheckout: string;
  readonly storePath: string;
  readonly branch: string;
};

export type Context = Place & { readonly feature: string };

export async function resolvePlace(deps: Deps): Promise<Place> {
  const [worktree, commonDir, branch] = await Promise.all([deps.git.worktree(deps.cwd), deps.git.commonDir(deps.cwd), deps.git.branch(deps.cwd)]);
  const mainCheckout = dirname(commonDir);
  return { worktree, mainCheckout, storePath: join(mainCheckout, '.team', 'team.db'), branch };
}

/**
 * The flag, then TEAM_FEATURE, then the feature whose Run has the current branch, then the only open Run.
 * Never the branch name itself: the Orchestrator works on the base branch, which is no feature.
 */
export function resolveFeature(deps: Deps, store: EventStore, branch: string, flag: string | undefined): string {
  const given = flag ?? deps.featureFromEnv;
  if (given !== undefined) {
    return given;
  }
  const runs = store.runs();
  const open = runs.filter(({ closed }) => !closed);
  const here = runs.filter((run) => run.branch === branch);
  // An open Run first: a closed one may have used the same branch.
  const found = only(here.filter(({ closed }) => !closed)) ?? only(here) ?? only(open);
  if (found) {
    return found.feature;
  }
  throw new Error(
    open.length > 0
      ? `several features have an open Run: ${open.map(({ feature, runId, branch: its }) => `${feature} (${runId}, ${its})`).join(', ')}\n  fix: --feature <f>`
      : `no feature has an open Run\n  fix: ${startRun('<f>')}${runs.length > 0 ? `, or --feature <f> for a closed one: ${runs.map(({ feature }) => feature).join(', ')}` : ''}`,
  );
}

const only = (runs: readonly RecordedRun[]): RecordedRun | undefined => (runs.length === 1 ? runs[0] : undefined);
