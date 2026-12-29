import type { NewEvent, TeamEvent } from '../domain/events.ts';

/** One per repository, shared by every worktree. */
export interface EventStore {
  /** One write transaction: other `team` processes wait, appends land together or not at all. */
  transaction<T>(work: (tx: EventTx) => Promise<T>): Promise<T>;
  close(): void;
}

export interface EventTx {
  /** The feature's events in `seq` order, already upcast. */
  read(feature: string): TeamEvent[];
  append(events: readonly NewEvent[]): TeamEvent[];
}
