// What `team submit` checks before it decides: its files and commits are facts about the worker's worktree, not about the Run.
import { resolve } from 'node:path';
import { submit } from '../usecases/submit.ts';
import type { Deps } from './deps.ts';
import { refused, runCommand } from './pipeline.ts';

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

export async function runSubmit(deps: Deps, { feature, ticket, role, round, attempt, verdict, report, commit: ref }: SubmitFlags): Promise<number> {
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
