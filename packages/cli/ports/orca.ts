import type { WorkerDone, WorkerLaunch } from '../domain/plan.ts';
import type { OrcaPrompt, OrcaQuestion, OrcaTask, OrcaWorker } from '../domain/snapshot.ts';

/**
 * Orca owns Runs, Tasks and Dispatches; `team` reads them on every call and keeps no copy.
 * Every call passes the Run explicitly and never binds one (docs/orca-contract.md).
 */
export interface Orca {
  /** A new Run; the caller's other Runs stay bound. */
  createRun(objective: string): Promise<string>;
  tasks(runId: string): Promise<OrcaTask[]>;
  /** Every Dispatch of the Run, newest first. */
  workers(runId: string): Promise<OrcaWorker[]>;
  /** Questions to the Run's coordinator that still wait for a reply. */
  questions(runId: string): Promise<OrcaQuestion[]>;
  /** Permission prompts still open, from the coordinator's recent mail. */
  prompts(runId: string): Promise<OrcaPrompt[]>;
  /** Returns the new Task's id. Each call makes one: Orca has no key to reuse it by. */
  createTask(runId: string, title: string, spec: string): Promise<string>;
  /** `workspace` is the absolute path the worker runs in. */
  startWorker(runId: string, taskId: string, launch: WorkerLaunch): Promise<{ readonly dispatchId: string; readonly workspace: string }>;
  /**
   * More work for a finished worker, in its own session with what it remembers, reopened if Orca closed it.
   * Orca makes a new Task and Dispatch for it.
   */
  followUp(runId: string, dispatchId: string, subject: string, spec: string): Promise<{ readonly taskId: string; readonly dispatchId: string }>;
  /** From the worker's own session: Orca settles its Task and wakes the Orchestrator. */
  workerDone(done: WorkerDone): Promise<void>;
  /** Refused by Orca when the worktree has untracked files, unless `discardUntracked`. The local branch stays. Resolves only once Orca confirms the worktree is gone. */
  removeWorktree(path: string, discardUntracked: boolean): Promise<void>;
}
