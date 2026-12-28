import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { object, text } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { checkReviewTier } from '../state/rules.ts';
import { bindLinks, type Facts, factsOf, runInfo, specsOf, tasksOf } from '../state/run.ts';
import { readState, updateState } from '../state/store.ts';
import type { Context } from './context.ts';
import { open, openRun } from './feature.ts';
import { mark, say } from './output.ts';
import { specPath } from './spec.impl.ts';
import { shortTitle } from './task.rules.ts';
import type { TaskFlags } from './task.spec.ts';

/** Ticket name or Goal, prefixed with the kind for follow-ups ("fix r1: ..."). */
function defaultTitle(facts: Facts) {
  const [goal = ''] = (facts.goal ?? '').trim().split(/\r?\n/);
  const what = facts.ticket ? basename(facts.ticket, '.md').replace(/^\d+-/, '').replaceAll('-', ' ') : shortTitle(goal);
  const plain = ['build', 'review', 'other'].includes(facts.kind);
  const round = facts.round ? ` r${String(facts.round)}` : '';
  return what && !plain ? `${facts.kind}${round}: ${what}` : what;
}

export function createTask(named: string | undefined, given: string, { title, deps }: TaskFlags) {
  const { dir } = open(named);
  const spec = specPath(dir, given);
  if (!spec) {
    throw new Refusal(`task: spec ${given} not found`);
  }
  const state = readState(dir);
  const { run } = runInfo(state);
  const specs = specsOf(state);
  const written = object(Object.hasOwn(specs, spec) ? specs[spec] : undefined);
  const facts = factsOf(written, `specs.${spec}`);
  if (!facts || !text(written.text)) {
    throw new Refusal(`task: spec ${spec} was not written by team spec in this Run`);
  }
  checkReviewTier(tasksOf(state), facts.role, facts.routing?.tier ?? '');
  const links = bindLinks(tasksOf(state), facts);
  const label = title || defaultTitle(facts);
  if (!label) {
    throw new Refusal('task: --title required (spec has no Ticket or Goal)');
  }
  const full = label.startsWith(`${facts.role}: `) ? label : `${facts.role}: ${label}`;
  // Orca reads the file: rewrite it with the generated text, so whatever was edited in it never counts.
  writeFileSync(spec, text(written.text));
  const args = ['orchestration', 'task-create', '--run', run, '--spec-file', spec, '--task-title', full];
  const result = object(orcaCall(deps ? [...args, '--deps', JSON.stringify(deps.split(',').filter(Boolean))] : args));
  const id = text(result.taskId) || text(result.id);
  if (!id) {
    throw new Refusal('task: receipt has no taskId');
  }
  updateState(dir, (latest) => ({
    ...latest,
    tasks: { ...object(latest.tasks), [id]: { spec, title: full, dispatches: [], ...facts, ...(links ? { links } : {}) } },
  }));
  mark('task', run, { task: id });
  return id;
}

export function runTask(this: Context, flags: TaskFlags, spec: string) {
  openRun(this.feature);
  say(createTask(this.feature, spec, flags));
}
