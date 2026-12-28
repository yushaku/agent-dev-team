// `team agents --check`: models.catalog, tiers and roles of the config against what this host can launch.
import { array, object, text, unknown } from '../../ledger/json.ts';
import type { Project } from '../config/project.ts';
import type { Agent } from './inventory.ts';
import type { Model } from './probes.ts';

type Findings = { errors: string[]; warnings: string[] };
const tierNames = ['fast', 'work', 'top'];
const roleNames = ['builder', 'reviewer', 'support-engineer'];
const list = (value: unknown) => (array(unknown)(value) ?? []).map((item) => text(item));

function checkModel(entry: Record<string, unknown>, agent: Agent, known: Model | undefined, at: string, out: Findings) {
  if (entry.model === null || entry.model === undefined || !agent.launch.model || known) {
    return;
  }
  const model = text(entry.model);
  if (agent.modelsComplete) {
    out.errors.push(`${at}: model ${model} is not in ${agent.source?.split(',')[0] ?? agent.id}`);
  } else {
    out.warnings.push(`${at}: model ${model} not listed by ${agent.id}; check it launches`);
  }
}

function checkEffort(entry: Record<string, unknown>, agent: Agent, known: Model | undefined, at: string, out: Findings) {
  const effort = text(entry.effort);
  if (!effort) {
    return;
  }
  const model = text(entry.model);
  if (agent.launch.effort === null) {
    out.errors.push(`${at}: ${agent.id} takes no effort; use effort: null`);
  }
  if (!model) {
    out.errors.push(`${at}: Orca needs --model with --effort; set model or effort: null`);
  }
  if (known && known.efforts.length > 0 && !known.efforts.includes(effort)) {
    out.errors.push(`${at}: ${model} supports effort ${known.efforts.join('|')}, not ${effort}`);
  }
  if (known && known.efforts.length === 0 && agent.launch.effort) {
    out.errors.push(`${at}: ${model} lists no effort levels; use effort: null`);
  }
  if (agent.id === 'claude' && model.includes('haiku')) {
    out.errors.push(`${at}: Orca refuses an effort for haiku; use effort: null`);
  }
}

function checkEntry(alias: string, value: unknown, agents: Agent[], out: Findings) {
  if (value === null || typeof value !== 'object') {
    out.errors.push(`${alias}: not a map`);
    return;
  }
  const entry = object(value);
  const at = `catalog.${alias}`;
  const name = text(entry.agent);
  const agent = agents.find((a) => a.id === name);
  if (!name) {
    out.errors.push(`${at}: agent missing`);
  } else if (!agent) {
    const installed = agents.map((a) => a.id).join(', ');
    (entry.enabled === false ? out.warnings : out.errors).push(`${at}: agent ${name} is not installed for Orca (installed: ${installed})`);
  } else if (entry.enabled !== false) {
    if (text(entry.model) && !agent.launch.model) {
      out.errors.push(`${at}: Orca ignores --model for ${agent.id}; use model: null`);
    }
    const known = agent.models.find((m) => m.id === entry.model);
    checkEffort(entry, agent, known, at, out);
    checkModel(entry, agent, known, at, out);
  }
}

function checkTiers({ catalog, tiers }: Project, agents: Agent[], out: Findings) {
  const agentOf = (alias: string) => {
    const entry = object(Object.hasOwn(catalog, alias) ? catalog[alias] : undefined);
    return entry.enabled !== false && agents.some((a) => a.id === entry.agent) ? text(entry.agent) : '';
  };
  out.warnings.push(...tierNames.filter((t) => !Object.hasOwn(tiers, t)).map((t) => `tiers.${t} is missing`));
  for (const [tier, aliases] of Object.entries(tiers)) {
    if (!tierNames.includes(tier)) {
      out.errors.push(`tiers.${tier}: tier names are fast, work, top`);
    }
    out.errors.push(
      ...list(aliases)
        .filter((a) => !Object.hasOwn(catalog, a))
        .map((a) => `tiers.${tier}: ${a} is not in catalog`),
    );
    const [only, ...more] = new Set(
      list(aliases)
        .map((a) => agentOf(a))
        .filter(Boolean),
    );
    if (!only) {
      out.errors.push(`tiers.${tier}: no enabled, installed entry`);
    } else if (more.length === 0) {
      out.warnings.push(`tiers.${tier}: one agent (${only}); a rate limit blocks the tier`);
    }
  }
}

function checkRoles({ catalog, tiers, roles }: Project, out: Findings) {
  for (const [role, value] of Object.entries(roles)) {
    if (!roleNames.includes(role)) {
      out.errors.push(`roles.${role}: roles are ${roleNames.join(', ')}`);
    }
    const tier = text(object(value).tier);
    for (const alias of list(object(value).prefer)) {
      if (!Object.hasOwn(catalog, alias)) {
        out.errors.push(`roles.${role}: ${alias} is not in catalog`);
      } else if (tier && !list(tiers[tier]).includes(alias)) {
        out.errors.push(`roles.${role}: ${alias} is not in tier ${tier}`);
      }
    }
  }
}

export function checkModels(agents: Agent[], project: Project): Findings {
  const out: Findings = { errors: [], warnings: [] };
  if (Object.keys(project.catalog).length === 0) {
    out.errors.push('models.catalog is empty');
  }
  for (const [alias, entry] of Object.entries(project.catalog)) {
    checkEntry(alias, entry, agents, out);
  }
  checkTiers(project, agents, out);
  checkRoles(project, out);
  return out;
}
