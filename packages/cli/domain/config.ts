// The project's `.team/config.yaml`, as the domain sees it. Roles and hooks are data, not code.
import type { EventType } from './events.ts';

export const severities = ['warn', 'deny', 'off'] as const;
export type Severity = Exclude<(typeof severities)[number], 'off'>;

export const tierNames = ['fast', 'work', 'top'] as const;
export type Tier = (typeof tierNames)[number];

export type RoleSpec = {
  /** The tier a role launches on when `--tier` is not given. */
  readonly tier: Tier;
  /** The skill its worker loads: a directory of the agent skills dir. */
  readonly skill: string;
  /** Aliases to try before the rest of the tier; all in `tier`, so `--tier` with another one skips those it lacks. */
  readonly prefer?: readonly string[];
  /** The role whose work this one reviews. */
  readonly reviews?: string;
};

/** What a worker launches with; an absent `model` or `effort` leaves the agent's own setting. */
export type CatalogEntry = { readonly agent: string; readonly model?: string; readonly effort?: string };

/** A tracker to write to: Jizen through the Orchestrator's MCP. `createIn`: the project an unlinked ticket gets a task in. */
export type TrackerConfig = { readonly createIn?: string };

export type ProjectConfig = {
  /** Absent: the Run owes no tracker writes. */
  readonly tracker?: TrackerConfig;
  /** The branch a feature branch starts from. */
  readonly base: string;
  /** By alias, enabled entries only. */
  readonly catalog: Readonly<Record<string, CatalogEntry>>;
  /** Aliases of `catalog`, first choice first. */
  readonly tiers: Readonly<Record<Tier, readonly string[]>>;
  readonly roles: Readonly<Record<string, RoleSpec>>;
  /** The ids of `roles` as the file lists them; object keys would put a number-like id first. Absent without a file list. */
  readonly roleOrder?: readonly string[];
  /** How many Tasks of a Run may be out at once (`flow.max_concurrent_agents`). */
  readonly maxAgents: number;
  /** A project's own severity for a policy id; 'off' skips it. */
  readonly policies: Readonly<Record<string, Severity | 'off'>>;
  /** By event type: `tracker.sync`, `pr.draft` or a script path under `.team/scripts/`. */
  readonly hooks: Readonly<Partial<Record<EventType, readonly string[]>>>;
};

/** The role whose work `role` reviews; undefined for a role that does not review. */
export const reviewedRole = (config: ProjectConfig, role: string): string | undefined =>
  Object.hasOwn(config.roles, role) ? config.roles[role].reviews : undefined;

/** The roles that check another's work, in config order. */
export const checkRoles = (config: ProjectConfig): readonly string[] =>
  (config.roleOrder ?? Object.keys(config.roles)).filter((role) => reviewedRole(config, role) !== undefined);

/** The skill of a role that names none and is not built in. */
export const unlistedSkill = (role: string): string => (role === 'qc' ? 'qc' : `team-${role}`);

export const defaultConfig: ProjectConfig = {
  base: 'main',
  maxAgents: 3,
  catalog: {},
  tiers: { fast: [], work: [], top: [] },
  roles: {
    builder: { tier: 'work', skill: 'team-builder' },
    reviewer: { tier: 'top', skill: 'team-reviewer', reviews: 'builder' },
    'support-engineer': { tier: 'work', skill: 'team-support-engineer' },
  },
  policies: {},
  hooks: {},
};
