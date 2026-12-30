// What a use case returns: the effects to apply and the events to record, or a refusal.
import type { CatalogEntry } from './config.ts';
import type { NewEvent } from './events.ts';

/** What a worker starts with. `newChild` names a new worktree, started at the commit `base`; `path` is an existing one. */
export type WorkerLaunch = CatalogEntry & {
  readonly worktree: { readonly newChild: string; readonly base: string } | { readonly path: string };
};

/** A launch as a use case plans it: a new worktree starts at the commit the effect `baseKey` reads. */
export type PlannedLaunch = CatalogEntry & {
  readonly worktree: { readonly newChild: string; readonly baseKey: string } | { readonly path: string };
};

/** `key` names what an effect makes; one that makes nothing has none. Orca creates a new one each time: the recorded event is what stops a repeat. */
export type Effect =
  | { readonly kind: 'orca.createRun'; readonly key: string; readonly objective: string }
  /** The commit `branch` is at; fails when it has none. */
  | { readonly kind: 'git.readCommit'; readonly key: string; readonly branch: string }
  | { readonly kind: 'git.ensureBranch'; readonly key: string; readonly branch: string; readonly base: string }
  /** Moves the worktree at `path` forward to the commit read under `commitKey`. */
  | { readonly kind: 'git.fastForward'; readonly path: string; readonly commitKey: string }
  | { readonly kind: 'orca.createTask'; readonly key: string; readonly title: string; readonly spec: string }
  | { readonly kind: 'orca.startWorker'; readonly key: string; readonly taskKey: string; readonly launch: PlannedLaunch }
  /**
   * More work for the finished worker of `dispatchId`, in its own session: Orca makes the Task (at `taskKey`) and the Dispatch (at `key`).
   * `workspace` is where it runs; `fresh` the command that starts a new worker instead, should Orca refuse.
   */
  | {
      readonly kind: 'orca.followUp';
      readonly key: string;
      readonly taskKey: string;
      readonly dispatchId: string;
      readonly workspace: string;
      readonly subject: string;
      readonly spec: string;
      readonly fresh: string;
    }
  /** Commits `tree` with parents `from` and `commit` and moves `branch` to it, no checkout; fails when the branch is no longer at `from`. */
  | {
      readonly kind: 'git.merge';
      readonly key: string;
      readonly branch: string;
      readonly from: string;
      readonly commit: string;
      readonly tree: string;
      readonly message: string;
    }
  | { readonly kind: 'orca.removeWorktree'; readonly path: string; readonly discardUntracked: boolean };

/** What a worker's `worker_done` mail says. `failed` means only that the worker could not finish; the verdict goes in the text. */
export type WorkerDone = {
  readonly taskId: string;
  readonly dispatchId: string;
  readonly outcome: 'succeeded' | 'failed';
  /** Absolute. */
  readonly reportPath: string;
  readonly subject: string;
  readonly body: string;
};

/** Runs once the events are committed, also when they had been recorded before: a rerun repeats it. */
export type AfterEffect =
  | { readonly kind: 'orca.workerDone'; readonly done: WorkerDone }
  /** Into the team repo's store; its `idemKey` keeps a rerun from counting twice. */
  | { readonly kind: 'inbox.receive'; readonly event: NewEvent };

/**
 * The ids the effects made, by effect `key` (a Run, Task or Dispatch id); a started worker's path is at `workspaceKey(key)`,
 * and the commit a new worktree started at is at `startCommitKey(key)`.
 */
export type Made = ReadonlyMap<string, string>;

export const workspaceKey = (workerKey: string): string => `${workerKey}:workspace`;
export const startCommitKey = (workerKey: string): string => `${workerKey}:start`;
export const integrateKey = (feature: string, ticket: string): string => `integrate:${feature}:${ticket}`;
/** Made or read by Git: nothing to clean up in Orca. */
export const isGitKey = (key: string): boolean => key.endsWith(':start') || key.startsWith('integrate:');

export type Warning = { readonly policy: string; readonly message: string; readonly fix: string };

type PlanOptions = {
  readonly effects?: readonly Effect[];
  readonly after?: readonly AfterEffect[];
  /** Lines to print once recorded: choices made for the caller. */
  readonly notes?: readonly string[];
  /** What to print as `next:` when the caller is not the Orchestrator; the Run's next list otherwise. */
  readonly next?: string;
};

export type Decision =
  | (PlanOptions & {
      readonly kind: 'plan';
      /** The events to record once the effects ran; pure, so ids an effect made can go into an event. */
      readonly record: (made: Made) => readonly NewEvent[];
    })
  | { readonly kind: 'refusal'; readonly message: string; readonly fix: string };

export const plan = (events: readonly NewEvent[] | ((made: Made) => readonly NewEvent[]), options: PlanOptions = {}): Decision => ({
  ...options,
  kind: 'plan',
  record: typeof events === 'function' ? events : () => events,
});

export const refuse = (message: string, fix: string): Decision => ({ kind: 'refusal', message, fix });
