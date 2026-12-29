// Ports the shell calls after a commit, from the hooks of `.team/config.yaml`.
import type { TeamEvent } from '../domain/events.ts';

export interface Tracker {
  sync(event: TeamEvent): Promise<void>;
}

export interface HookRunner {
  /** Runs a project script with the event on stdin. */
  run(script: string, event: TeamEvent): Promise<void>;
}
