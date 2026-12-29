// The project's `.team/config.yaml`, as the domain sees it. Roles and hooks are data, not code.
import type { EventType } from './events.ts';

export type Severity = 'warn' | 'deny';

type RoleSpec = {
  /** The tier a role launches on when `--tier` is not given. */
  readonly tier: string;
  /** The role whose work this one reviews. */
  readonly reviews?: string;
};

export type ProjectConfig = {
  /** The branch a feature branch starts from. */
  readonly base: string;
  readonly roles: Readonly<Record<string, RoleSpec>>;
  /** A project's own severity for a policy id; 'off' skips it. */
  readonly policies: Readonly<Record<string, Severity | 'off'>>;
  /** By event type: `tracker.sync`, `pr.draft` or a script path under `.team/scripts/`. */
  readonly hooks: Readonly<Partial<Record<EventType, readonly string[]>>>;
};

export const defaultConfig: ProjectConfig = {
  base: 'main',
  roles: { builder: { tier: 'work' }, reviewer: { tier: 'top', reviews: 'builder' } },
  policies: {},
  hooks: {},
};
