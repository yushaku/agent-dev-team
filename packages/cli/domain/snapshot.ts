// Everything a use case decides on. The shell loads it; use cases never fetch.
import type { ProjectConfig } from './config.ts';
import type { TeamEvent } from './events.ts';
import type { RunState } from './state.ts';

type TaskStatus = 'pending' | 'ready' | 'dispatched' | 'completed' | 'failed' | 'blocked';

/** A Task as Orca reports it now (`task-list`); Orca owns it. Its role and ticket come from team's own events. */
export type OrcaTask = {
  readonly id: string;
  readonly status: TaskStatus;
  readonly title: string;
};

export type Snapshot = {
  readonly state: RunState;
  /** The feature's events in `seq` order: what `state` was folded from. */
  readonly events: readonly TeamEvent[];
  readonly tasks: readonly OrcaTask[];
  readonly worktree: string;
  /** Planned ticket paths are relative to it. */
  readonly mainCheckout: string;
  readonly branch: string;
  readonly config: ProjectConfig;
  /** The absolute path of the running CLI, for a worker to call. */
  readonly teamBin: string;
  /** Holds `team-<role>/SKILL.md`. */
  readonly skillsDir: string;
};
