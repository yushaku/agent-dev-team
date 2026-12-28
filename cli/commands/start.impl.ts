import { realpathSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { object } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { checkReviewTerminal } from '../state/rules.ts';
import { factsOf, type Links, linksOf, specsOf, tasksOf } from '../state/run.ts';
import { readState, updateState } from '../state/store.ts';
import type { Context } from './context.ts';
import { checkFlags, dispatchTask, Launched, reuseTerminal } from './dispatch.impl.ts';
import { open } from './feature.ts';
import { note } from './output.ts';
import { isFile, refuseFill, writeSpec } from './spec.impl.ts';
import type { StartFlags } from './start.spec.ts';
import { createTask } from './task.impl.ts';

function remove(dir: string, spec: string) {
  rmSync(spec, { force: true });
  updateState(dir, (state) => ({ ...state, specs: Object.fromEntries(Object.entries(object(state.specs)).filter(([path]) => path !== spec)) }));
  note(`team: removed ${spec}`);
}

/** What can be told before anything is written: the dispatch flags and whose terminal the worker gets. */
function checkSession(dir: string, target: string, { terminal, reuse }: StartFlags, given?: Links) {
  checkFlags({ terminal, reuse });
  const state = readState(dir);
  const tasks = tasksOf(state);
  const specs = specsOf(state);
  const path = isFile(target) ? realpathSync(resolve(target)) : '';
  const facts = path && Object.hasOwn(specs, path) ? factsOf(specs[path], `specs.${path}`) : undefined;
  const role = path ? (facts?.role ?? '') : target;
  checkReviewTerminal(tasks, role, reuse ? reuseTerminal(tasks, reuse, given ?? (facts && linksOf(tasks, facts))) : (terminal ?? ''));
}

export function runStart(this: Context, flags: StartFlags, target: string, links?: Links) {
  const { dir, feature } = open(this.feature);
  refuseFill('start', flags);
  checkSession(dir, target, flags, links);
  const { title, deps, terminal, ...spec } = flags;
  const made = !isFile(target) && ['builder', 'reviewer', 'support-engineer'].includes(target);
  const [extra] = Object.keys(spec).filter((k) => k !== 'reuse' && spec[k as keyof typeof spec] !== undefined);
  if (!made && extra) {
    throw new Refusal(`start: spec flags (--${extra}) need a role, not an existing spec`);
  }
  const file = made ? writeSpec(this.feature, target, spec, links) : target;
  let id: string;
  try {
    id = createTask(this.feature, file, { title, deps });
  } catch (error) {
    // A refused Task removes the spec start wrote, so its number is not consumed.
    if (made) {
      remove(dir, file);
    }
    throw error;
  }
  if (made) {
    note(`team: spec ${file}`);
  }
  try {
    dispatchTask(this.feature, id, { terminal, reuse: flags.reuse });
  } catch (error) {
    // A refused start leaves a ready Task with no worker. Do not touch it: say how to settle it.
    if (!(error instanceof Launched)) {
      const kept = flags.reuse ? ` --reuse ${flags.reuse}` : '';
      note(
        `team: Task ${id} is ready with no worker. Same spec, cause fixed: team dispatch ${feature} ${id}${kept}. Spec wrong (Routing is create-only): orca orchestration task-update --id ${id} --status failed --result "<why>", then a new team start.`,
      );
    }
    throw error;
  }
}
