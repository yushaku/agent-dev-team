import type { ProjectConfig } from '../domain/config.ts';

export interface ConfigSource {
  /** `.team/config.yaml` of the worktree, with defaults for what it leaves out. */
  load(worktree: string): Promise<ProjectConfig>;
}
