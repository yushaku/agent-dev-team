import type { OrcaTask } from '../domain/snapshot.ts';

/**
 * Orca owns Runs, Tasks and Dispatches; `team` reads them on every call and keeps no copy.
 * Every call passes the Run explicitly and never binds one (docs/orca-contract.md).
 */
export interface Orca {
  /** A new Run; the caller's other Runs stay bound. */
  createRun(objective: string): Promise<string>;
  tasks(runId: string): Promise<OrcaTask[]>;
  /** Returns the Task id; an existing Task with the same key is reused. */
  ensureTask(runId: string, key: string, role: string, ticket: string): Promise<string>;
  dispatch(runId: string, taskId: string, catalog: string): Promise<void>;
}
