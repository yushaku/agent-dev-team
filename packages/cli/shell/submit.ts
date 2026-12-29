// What `team submit` checks before it decides: its files and commits are facts about the worker's worktree, not about the Run.
import { resolve } from 'node:path';
import type { TeamEvent } from '../domain/events.ts';
import { taskOf } from '../domain/state.ts';
import { submit } from '../usecases/submit.ts';
import { resolveFeature, resolvePlace } from './context.ts';
import type { Deps } from './deps.ts';
import { inputFacts, observeWorker, refused } from './observe.ts';
import { runCommand } from './pipeline.ts';

export type SubmitFlags = {
  readonly feature?: string;
  readonly ticket: string;
  readonly role: string;
  readonly round: number;
  readonly attempt: number;
  readonly verdict: string;
  readonly report: string;
  readonly commit?: string;
};

/** The worker's Task, for telemetry only: it fails nothing, the command reports its own errors. */
async function findTask(deps: Deps, { feature, ticket, role, round, attempt }: SubmitFlags): Promise<TeamEvent | undefined> {
  const asked = feature ?? deps.featureFromEnv;
  deps.telemetry.set(asked ? { 'team.feature': asked } : {});
  try {
    const place = await resolvePlace(deps);
    deps.telemetry.set({ 'team.project': place.mainCheckout });
    if (!(await deps.isFile(place.storePath))) {
      return;
    }
    const store = deps.openStore(place.storePath);
    try {
      const named = resolveFeature(deps, store, place.branch, feature);
      deps.telemetry.set({ 'team.feature': named });
      return taskOf(store.read(named), { ticket, role, round, attempt });
    } finally {
      store.close();
    }
  } catch {
    // Not a repository, or no feature to name: the facts from the flags are all there is.
    return;
  }
}

export async function runSubmit(deps: Deps, flags: SubmitFlags): Promise<number> {
  const { feature, ticket, role, round, attempt, verdict, report, commit: ref } = flags;
  // Before any check: a refused submit is still the worker's, and linked to its dispatch.
  deps.telemetry.set(inputFacts(flags));
  observeWorker(deps, await findTask(deps, flags));
  const reportPath = resolve(deps.cwd, report);
  if (!(await deps.isFile(reportPath))) {
    return refused(deps, `no report file at ${reportPath}`, 'write the report first, or correct --report; a relative path starts at the current directory');
  }
  const commit = ref === undefined ? undefined : await deps.git.commit(deps.cwd, ref);
  if (ref !== undefined && !commit) {
    return refused(deps, `--commit "${ref}" is not a commit in this repository`, 'pass the sha git rev-parse HEAD prints, or leave --commit out');
  }
  return runCommand(deps, submit, { ticket, role, round, attempt, verdict, reportPath, commit }, { feature });
}
