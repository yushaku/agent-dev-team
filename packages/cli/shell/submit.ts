// What `team submit` checks before it decides: its files and commits are facts about the worker's worktree, not about the Run.
import { dirname, resolve } from 'node:path';
import { submit } from '../usecases/submit.ts';
import type { Deps } from './deps.ts';
import { inputFacts, refused } from './observe.ts';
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

/** A refusal before the Run is read still names its project, feature and Task. */
async function refusedEarly(deps: Deps, flags: SubmitFlags, message: string, fix: string): Promise<number> {
  const commonDir = await deps.git.commonDir(deps.cwd).catch(() => {});
  const feature = flags.feature ?? deps.featureFromEnv;
  deps.telemetry.set({ ...inputFacts(flags), ...(commonDir && { 'team.project': dirname(commonDir) }), ...(feature && { 'team.feature': feature }) });
  return refused(deps, message, fix);
}

export async function runSubmit(deps: Deps, flags: SubmitFlags): Promise<number> {
  const { feature, ticket, role, round, attempt, verdict, report, commit: ref } = flags;
  const reportPath = resolve(deps.cwd, report);
  if (!(await deps.isFile(reportPath))) {
    return refusedEarly(
      deps,
      flags,
      `no report file at ${reportPath}`,
      'write the report first, or correct --report; a relative path starts at the current directory',
    );
  }
  const commit = ref === undefined ? undefined : await deps.git.commit(deps.cwd, ref);
  if (ref !== undefined && !commit) {
    return refusedEarly(deps, flags, `--commit "${ref}" is not a commit in this repository`, 'pass the sha git rev-parse HEAD prints, or leave --commit out');
  }
  return runCommand(deps, submit, { ticket, role, round, attempt, verdict, reportPath, commit }, { feature });
}
