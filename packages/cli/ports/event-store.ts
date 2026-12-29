import type { NewEvent, TeamEvent } from '../domain/events.ts';

export type Appended = {
  readonly recorded: readonly TeamEvent[];
  /** The rows found for an `idemKey` that was recorded before. */
  readonly existing: readonly TeamEvent[];
};

/** One per repository, shared by every worktree. It never holds a lock between calls. */
export interface EventStore {
  /** The feature's events in `seq` order, already upcast. */
  read(feature: string): TeamEvent[];
  /** All of them or none, in one short write transaction. */
  append(events: readonly NewEvent[]): Appended;
  close(): void;
}
