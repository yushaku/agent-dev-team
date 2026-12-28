import { existsSync, mkdirSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { type Routing, routingFor } from '../config/catalog.ts';
import type { Project } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { commitOf } from '../state/repo.ts';
import { checkReviewTier } from '../state/rules.ts';
import { factsOf, type Links, linksFor, reuseFrom, runInfo, specsOf, type Task, tasksOf } from '../state/run.ts';
import { teamDir, updateState } from '../state/store.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { say } from './output.ts';
import { render } from './spec.render.ts';
import type { SpecFlags } from './spec.spec.ts';

const roles = ['builder', 'reviewer', 'support-engineer'];
const kinds = ['build', 'review', 'fix', 're-review', 'delivery', 'close', 'merge', 'other'];
const causes = ['defect', 'requirements', 'scope', 'standards'];

export const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/** The spec `ref` names: a bare file name in the feature's specs/, else a path (absolute or relative to cwd); '' when neither. */
export function specPath(dir: string, ref: string) {
  const found = [...(ref && basename(ref) === ref ? [join(dir, 'specs', ref)] : []), ref].find((path) => isFile(path));
  return found ? realpathSync(resolve(found)) : '';
}

function features() {
  const dir = teamDir();
  return existsSync(dir) ? readdirSync(dir).filter((f) => existsSync(join(dir, f, 'run.json'))) : [];
}

function kindOf(role: string, flags: SpecFlags) {
  const byRole = new Map([
    ['reviewer', 'review'],
    ['builder', 'build'],
  ]);
  return flags.kind || (byRole.get(role) ?? 'other');
}

/** The Orchestrator's judgment comes from flags only, so a spec is complete when it is written. */
function checkJudgment(flags: SpecFlags) {
  const needed = ['selection', ...(flags.ticket ? [] : (['goal', 'scope'] as const))] as const;
  const missing = [
    ...(flags.catalog || flags.reuse ? [] : ['--catalog (or --reuse)']),
    ...needed.filter((name) => !flags[name]?.trim()).map((name) => `--${name}`),
  ];
  if (missing.length > 0) {
    throw new Refusal(`spec: missing ${missing.join(', ')}`);
  }
}

/** A FILL: value is an unfilled template line, never a real one. */
export function refuseFill(command: string, given: object) {
  for (const [name, value] of Object.entries(given)) {
    if ([value].flat().some((v) => typeof v === 'string' && v.trimStart().startsWith('FILL:'))) {
      throw new Refusal(`${command}: --${name} starts with FILL:`);
    }
  }
}

function checkFlags(role: string, flags: SpecFlags) {
  if (!roles.includes(role)) {
    throw new Refusal(`spec: unknown feature or role '${role}' (roles: ${roles.join('|')}; features: ${features().join(',')})`);
  }
  const kind = kindOf(role, flags);
  if (!kinds.includes(kind)) {
    throw new Refusal(`spec: bad --kind ${kind}`);
  }
  const positive = /^[1-9]\d*$/.test(flags.round ?? '');
  if (!positive && (flags.round || kind === 'fix' || kind === 're-review')) {
    throw new Refusal(`spec: --round N (positive) required for ${kind}`);
  }
  if (flags.cause && !causes.includes(flags.cause)) {
    throw new Refusal(`spec: bad --cause ${flags.cause}`);
  }
  if (flags.name && !/^[\w.-]+$/.test(flags.name)) {
    throw new Refusal(`spec: bad --name ${flags.name} (letters, digits, ".", "_", "-")`);
  }
  if (flags.ticket && (flags.goal || flags.scope)) {
    throw new Refusal('spec: --ticket replaces --goal/--scope; pass one or the other');
  }
  if (flags.ticket && !isFile(flags.ticket)) {
    throw new Refusal(`spec: ticket ${flags.ticket} not found`);
  }
  return kind;
}

function routingOf(role: string, flags: SpecFlags, project: Project, tasks: [string, Task][], links: Links | undefined): Routing | null {
  if (flags.catalog) {
    return routingFor(project, role, flags.catalog, flags.tier ?? '');
  }
  if (!flags.reuse) {
    return null;
  }
  const last = reuseFrom(tasks, flags.reuse, links);
  if (!last) {
    throw new Refusal(`spec: --reuse ${flags.reuse}: no dispatched ${flags.reuse} Task in run.json`);
  }
  const routing = factsOf(last[1], `tasks.${last[0]}`)?.routing;
  if (!routing) {
    throw new Refusal(`spec: --reuse ${flags.reuse}: ${last[0]} has no Routing in run.json`);
  }
  if (flags.tier && routing.tier !== flags.tier) {
    throw new Refusal(`spec: --reuse ${flags.reuse} runs at tier ${routing.tier}, not ${flags.tier}`);
  }
  return routing;
}

export function nextNumber(dir: string) {
  const used = readdirSync(dir).flatMap((f) => /^(\d{2,})-.*\.md$/.exec(f)?.[1] ?? []);
  return String(Math.max(0, ...used.map(Number)) + 1).padStart(2, '0');
}

/** Everything that can refuse runs before the file is written, so a refusal leaves no spec behind. */
export function writeSpec(named: string | undefined, role: string, flags: SpecFlags, given?: Links) {
  const kind = checkFlags(role, flags);
  const { dir, project } = open(named);
  let file = '';
  updateState(dir, (state) => {
    const info = runInfo(state);
    const tasks = tasksOf(state);
    const specs = specsOf(state);
    const target = flags.target ? commitOf(info.path, flags.target) : '';
    if (flags.target && !target) {
      throw new Refusal(`spec: --target ${flags.target} is not a commit`);
    }
    const work = { ticket: flags.ticket ? resolve(flags.ticket) : null, goal: flags.goal || null, scope: flags.scope || null };
    // Only the named links are stored: `team task` looks the others up when it creates the Task.
    const routing = routingOf(role, flags, project, tasks, given ?? linksFor(tasks, kind, work));
    checkReviewTier(tasks, role, routing?.tier ?? '');
    checkJudgment(flags);
    const specDir = join(dir, 'specs');
    mkdirSync(specDir, { recursive: true });
    const number = nextNumber(specDir);
    const byRound = flags.round ? `-r${flags.round}` : '';
    const name = `${number}-${role}${flags.name ? `-${flags.name}` : byRound}`;
    const facts = {
      role,
      kind,
      round: flags.round ? Number(flags.round) : null,
      cause: flags.cause || null,
      target: target || null,
      routing,
      refs: [...(flags.ref ?? [])],
      output: join(dir, 'reports', `${name}.md`),
      ...work,
      selection: flags.selection || null,
      ...(given ? { links: given } : {}),
    };
    const path = join(realpathSync(specDir), `${name}.md`);
    const run = { dir, ...info, hasSpec: existsSync(join(dir, 'spec.md')), tasks };
    const content = render(facts, flags, project, run, number);
    writeFileSync(path, content, { flag: 'wx' });
    file = path;
    return { ...state, specs: { ...specs, [path]: { ...facts, text: content } } };
  });
  return file;
}

export function runSpec(this: Context, flags: SpecFlags, role: string) {
  refuseFill('spec', flags);
  say(writeSpec(this.feature, role, flags));
}
