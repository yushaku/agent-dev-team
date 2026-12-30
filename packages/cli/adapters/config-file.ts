// `.team/config.yaml` into the domain's ProjectConfig. Keys `team` does not use are ignored;
// a key it does use fails with the file and key when malformed, and takes its default when absent or null.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import {
  type CatalogEntry,
  defaultConfig,
  type ProjectConfig,
  type RoleSpec,
  severities,
  tierNames,
  type TrackerConfig,
  unlistedSkill,
} from '../domain/config.ts';
import { eventTypes } from '../domain/events.ts';
import type { ConfigSource } from '../ports/config-source.ts';

export const configFile: ConfigSource = {
  load: (mainCheckout) => {
    const file = join(mainCheckout, '.team', 'config.yaml');
    try {
      const source = readFileSync(file, 'utf8');
      return toConfig(parse(source), roleNames(source));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return defaultConfig;
      }
      throw new Error(`${file}: ${(error as Error).message}`, { cause: error });
    }
  },
};

/** The ids under models.roles as written: a Map keeps their order, an object does not. */
function roleNames(source: string): string[] {
  const root: unknown = parse(source, { mapAsMap: true });
  const models: unknown = root instanceof Map ? root.get('models') : undefined;
  const roles: unknown = models instanceof Map ? models.get('roles') : undefined;
  return roles instanceof Map ? [...roles.keys()].map(String) : [];
}

function toConfig(source: unknown, listed: readonly string[]): ProjectConfig {
  const root = mapping(source, 'top level');
  const models = mapping(root.models, 'models');
  const everyEntry = entries(models.catalog, 'models.catalog', catalogEntry);
  const isEnabled = (alias: string): boolean => everyEntry[alias].enabled;
  /** Unknown aliases are a mistake; disabled ones stay until the end, so `prefer` is checked against the tier as written. */
  const aliases = (value: unknown, key: string): string[] => {
    const listed = texts(value, key);
    const unknown = listed.find((alias) => !Object.hasOwn(everyEntry, alias));
    if (unknown !== undefined) {
      throw new Error(`${key}: "${unknown}" is not in models.catalog`);
    }
    return listed;
  };
  const tiers: ProjectConfig['tiers'] = { ...defaultConfig.tiers, ...entries(models.tiers, 'models.tiers', aliases, tierNames) };
  const role = (value: unknown, key: string, id: string): RoleSpec => {
    const base = Object.hasOwn(defaultConfig.roles, id) ? defaultConfig.roles[id] : undefined;
    const spec = roleSpec(value, key, base, unlistedSkill(id), aliases);
    const outside = spec.prefer?.find((alias) => !tiers[spec.tier].includes(alias));
    if (outside !== undefined) {
      throw new Error(`${key}.prefer: "${outside}" is not in models.tiers.${spec.tier}, the tier of role ${id}`);
    }
    return { ...spec, ...(spec.prefer && { prefer: spec.prefer.filter(isEnabled) }) };
  };
  const roles = entries(models.roles, 'models.roles', role);
  const tracker = trackerConfig(root.tracker);
  return {
    base: text(mapping(root.branches, 'branches').base, 'branches.base') ?? defaultConfig.base,
    maxAgents: count(mapping(root.flow, 'flow').max_concurrent_agents, 'flow.max_concurrent_agents') ?? defaultConfig.maxAgents,
    catalog: Object.fromEntries(
      Object.entries(everyEntry)
        .filter(([alias]) => isEnabled(alias))
        .map(([alias, { entry }]) => [alias, entry]),
    ),
    tiers: { fast: tiers.fast.filter(isEnabled), work: tiers.work.filter(isEnabled), top: tiers.top.filter(isEnabled) },
    // The file's order first (`next` suggests its first check), then the defaults it leaves out.
    roles: { ...roles, ...defaultConfig.roles, ...roles },
    ...(listed.length > 0 && { roleOrder: [...new Set([...listed, ...Object.keys(defaultConfig.roles)])] }),
    policies: entries(root.policies, 'policies', (value, key) => oneOf(value, key, severities)),
    hooks: entries(root.hooks, 'hooks', texts, eventTypes),
    ...(tracker && { tracker }),
  };
}

/** Only `type: jizen` with `write: true` is written to; another type's other keys are its own. */
function trackerConfig(value: unknown): TrackerConfig | undefined {
  const { type, write, project, create } = mapping(value, 'tracker');
  const kind = text(type, 'tracker.type');
  const writes = flag(write, 'tracker.write');
  if (writes && kind === undefined) {
    throw new Error('tracker.type: missing');
  }
  if (!writes || kind !== 'jizen') {
    return;
  }
  const id = text(project, 'tracker.project');
  if (!flag(create, 'tracker.create')) {
    return {};
  }
  if (id === undefined) {
    throw new Error('tracker.project: missing');
  }
  return { createIn: id };
}

function flag(value: unknown, key: string): boolean {
  if (value !== undefined && value !== null && typeof value !== 'boolean') {
    throw new TypeError(`${key}: expected true or false`);
  }
  return value === true;
}

function catalogEntry(value: unknown, key: string): { entry: CatalogEntry; enabled: boolean } {
  const { agent, model, effort, enabled = true } = mapping(value, key);
  if (typeof enabled !== 'boolean') {
    throw new TypeError(`${key}.enabled: expected true or false`);
  }
  const entry = { agent: text(agent, `${key}.agent`), model: text(model, `${key}.model`), effort: text(effort, `${key}.effort`) };
  if (entry.agent === undefined) {
    throw new Error(`${key}.agent: missing`);
  }
  return { enabled, entry: { agent: entry.agent, ...(entry.model && { model: entry.model }), ...(entry.effort && { effort: entry.effort }) } };
}

function roleSpec(value: unknown, key: string, base: RoleSpec | undefined, unnamedSkill: string, aliases: (value: unknown, key: string) => string[]): RoleSpec {
  const { tier, skill, prefer, reviews } = mapping(value, key);
  const reviewed = text(reviews, `${key}.reviews`) ?? base?.reviews;
  return {
    tier: oneOf(tier ?? base?.tier, `${key}.tier`, tierNames),
    skill: text(skill, `${key}.skill`) ?? base?.skill ?? unnamedSkill,
    ...(prefer !== undefined && prefer !== null && { prefer: aliases(prefer, `${key}.prefer`) }),
    ...(reviewed !== undefined && { reviews: reviewed }),
  };
}

/** Reads each value of a mapping; with `allowed`, any other name in it is an error. */
function entries<T>(value: unknown, key: string, read: (value: unknown, key: string, name: string) => T, allowed?: readonly string[]): Record<string, T> {
  const pairs = Object.entries(mapping(value, key)).map(([name, item]) => {
    const itemKey = `${key}.${name}`;
    if (allowed && !allowed.includes(name)) {
      throw new Error(`${itemKey}: unknown, expected one of ${allowed.join(', ')}`);
    }
    return [name, read(item, itemKey, name)] as const;
  });
  return Object.fromEntries(pairs);
}

function mapping(value: unknown, key: string): Readonly<Record<string, unknown>> {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${key}: expected a mapping`);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, key: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string' || value === '') {
    throw new TypeError(`${key}: expected a non-empty string`);
  }
  return value;
}

function count(value: unknown, key: string): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new TypeError(`${key}: expected a whole number from 1`);
  }
  return value;
}

function texts(value: unknown, key: string): string[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new TypeError(`${key}: expected a list of strings`);
  }
  return value;
}

function oneOf<T extends string>(value: unknown, key: string, allowed: readonly T[]): T {
  const found = allowed.find((item) => item === value);
  if (found === undefined) {
    throw new Error(`${key}: expected one of ${allowed.join(', ')}`);
  }
  return found;
}
