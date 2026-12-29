// Everything a use case decides on. The shell loads it; use cases never fetch.
import type { ProjectConfig } from './config.ts';
import type { TeamEvent } from './events.ts';
import type { RunState } from './state.ts';

type TaskStatus = 'pending' | 'dispatched' | 'completed' | 'failed' | 'stopped';

/** A Task as Orca reports it now; Orca owns it. */
export type OrcaTask = {
  readonly id: string;
  readonly role: string;
  readonly status: TaskStatus;
  readonly ticket?: string;
};

export type Snapshot = {
  readonly state: RunState;
  /** The feature's events in `seq` order: what `state` was folded from. */
  readonly events: readonly TeamEvent[];
  readonly tasks: readonly OrcaTask[];
  readonly branch: string;
  readonly config: ProjectConfig;
};
