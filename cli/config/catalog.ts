// Routing: a models.catalog entry with its tier from models.tiers.
import { object, text } from './json.ts';
import type { Project } from './project.ts';
import { Refusal } from './refusal.ts';

export type Routing = { tier: string; catalog: string; agent: string; model: string | null; effort: string | null };

const ranks = new Map([
  ['fast', 1],
  ['work', 2],
  ['top', 3],
]);
export const tierRank = (tier: string) => ranks.get(tier) ?? 0;

function entryOf(project: Project, alias: string) {
  if (!Object.hasOwn(project.catalog, alias)) {
    const aliases = Object.keys(project.catalog).toSorted().join(', ');
    throw new Refusal(`spec: catalog alias ${alias} not in models.catalog of ${project.file} (aliases: ${aliases})`);
  }
  const entry = object(project.catalog[alias]);
  if (!text(entry.agent)) {
    throw new Refusal(`spec: models.catalog.${alias} has no agent`);
  }
  if (entry.enabled === false) {
    throw new Refusal(`spec: models.catalog.${alias} is disabled (enabled: false)`);
  }
  return entry;
}

function tierOf(project: Project, role: string, alias: string, asked: string) {
  if (Object.keys(project.tiers).length === 0) {
    return asked || text(object(project.roles[role]).tier) || 'work';
  }
  const holding = Object.entries(project.tiers).flatMap(([tier, aliases]) => (Array.isArray(aliases) && aliases.includes(alias) ? [tier] : []));
  if (asked) {
    if (!holding.includes(asked)) {
      throw new Refusal(`spec: ${alias} is not in tier ${asked} (models.tiers puts it in: ${holding.join(' ') || 'none'})`);
    }
    return asked;
  }
  // The role's configured tier settles an alias of several tiers, and refuses one it does not hold.
  const own = text(object(project.roles[role]).tier);
  if (holding.includes(own)) {
    return own;
  }
  const [only, ...more] = holding;
  if (!only) {
    throw new Refusal(`spec: ${alias} is in no models.tiers entry; add it there or pass --tier`);
  }
  if (more.length > 0 || own) {
    const configured = own ? ` (models.roles.${role}.tier is ${own})` : '';
    throw new Refusal(`spec: ${alias} is in tiers ${holding.join(',')}; pass --tier${configured}`);
  }
  return only;
}

export function routingFor(project: Project, role: string, alias: string, asked: string): Routing {
  const entry = entryOf(project, alias);
  const tier = tierOf(project, role, alias, asked);
  if (!tierRank(tier)) {
    throw new Refusal(`spec: bad tier ${tier} (fast|work|top)`);
  }
  return { tier, catalog: alias, agent: text(entry.agent), model: text(entry.model) || null, effort: text(entry.effort) || null };
}
