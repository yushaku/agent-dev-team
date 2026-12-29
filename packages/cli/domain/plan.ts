// What a use case returns: the effects to apply and the events to record, or a refusal.
import type { CatalogEntry } from './config.ts';
import type { NewEvent } from './events.ts';

/** What a worker starts with. `newChild` names a new worktree; `path` is an existing one. */
export type WorkerLaunch = CatalogEntry & {
  readonly worktree: { readonly newChild: string; readonly baseBranch: string } | { readonly path: string };
};

/** `key` names what an effect makes. Orca creates a new one each time: the recorded event is what stops a repeat. */
export type Effect =
  | { readonly kind: 'orca.createRun'; readonly key: string; readonly objective: string }
  | { readonly kind: 'git.ensureBranch'; readonly key: string; readonly branch: string; readonly base: string }
  | { readonly kind: 'orca.createTask'; readonly key: string; readonly title: string; readonly spec: string }
  | { readonly kind: 'orca.startWorker'; readonly key: string; readonly taskKey: string; readonly launch: WorkerLaunch };

/** The ids the effects made, by effect `key` (a Run, Task or Dispatch id); a started worker's path is at `workspaceKey(key)`. */
export type Made = ReadonlyMap<string, string>;

export const workspaceKey = (workerKey: string): string => `${workerKey}:workspace`;

export type Warning = { readonly policy: string; readonly message: string; readonly fix: string };

export type Decision =
  | {
      readonly kind: 'plan';
      readonly effects: readonly Effect[];
      /** The events to record once the effects ran; pure, so ids an effect made can go into an event. */
      readonly record: (made: Made) => readonly NewEvent[];
      /** Lines to print once recorded: choices made for the caller. */
      readonly notes: readonly string[];
    }
  | { readonly kind: 'refusal'; readonly message: string; readonly fix: string };

export const plan = (
  events: readonly NewEvent[] | ((made: Made) => readonly NewEvent[]),
  effects: readonly Effect[] = [],
  notes: readonly string[] = [],
): Decision => ({
  kind: 'plan',
  effects,
  notes,
  record: typeof events === 'function' ? events : () => events,
});

export const refuse = (message: string, fix: string): Decision => ({ kind: 'refusal', message, fix });
