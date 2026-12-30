import type { NewEvent, TeamEvent } from '../domain/events.ts';

export type Appended = {
  readonly recorded: readonly TeamEvent[];
  /** The rows found for an `idemKey` that was recorded before. */
  readonly existing: readonly TeamEvent[];
  /** `openFeature` had closed: nothing was appended. */
  readonly closed?: boolean;
};

export type RecordedRun = { readonly feature: string; readonly runId: string; readonly branch: string; readonly closed: boolean };

/** One per repository, shared by every worktree. It never holds a lock between calls. */
export interface EventStore {
  /** The feature's events in `seq` order, already upcast. */
  read(feature: string): TeamEvent[];
  /** Every feature's events above `seq`, in `seq` order, already upcast. */
  readAfter(seq: number): TeamEvent[];
  /** Every feature with a `run.started`, oldest first. */
  runs(): RecordedRun[];
  /** All of them or none, in one short write transaction, which also checks that `openFeature` has no `run.closed`. */
  append(events: readonly NewEvent[], openFeature?: string): Appended;
  close(): void;
}
