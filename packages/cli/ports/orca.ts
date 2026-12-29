import type { OrcaTask } from '../domain/snapshot.ts';

/** Orca owns Runs, Tasks and Dispatches; `team` reads them on every call and keeps no copy. */
export interface Orca {
  /** The Run of a worktree; binds this process to it when Orca needs that, so callers never bind. */
  runFor(worktree: string): Promise<string | undefined>;
  tasks(runId: string): Promise<OrcaTask[]>;
  /** Returns the Task id; an existing Task with the same key is reused. */
  ensureTask(runId: string, key: string, role: string, ticket: string): Promise<string>;
  dispatch(runId: string, taskId: string, catalog: string): Promise<void>;
}
