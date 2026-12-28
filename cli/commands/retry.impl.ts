// A worker that failed to run, or a Task to start over (--fresh): stop its Dispatch, then dispatch the Task to a new worker.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { routingFor } from '../config/catalog.ts';
import { array, object, text, unknown } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { checkReviewTier } from '../state/rules.ts';
import { dispatchOf, factsOf, runInfo, tasksOf } from '../state/run.ts';
import { readState } from '../state/store.ts';
import type { Context } from './context.ts';
import { dispatchTask, Launched } from './dispatch.impl.ts';
import { openRun } from './feature.ts';
import { note, say } from './output.ts';
import type { RetryFlags } from './retry.spec.ts';
import { refuseFill } from './spec.impl.ts';

export function runRetry(this: Context, flags: RetryFlags, ref: string) {
  refuseFill('retry', flags);
  const reason = (flags.reason ?? '').trim().replaceAll(/\s+/g, ' ') || (flags.fresh ? 'fresh session' : '');
  if (!reason) {
    throw new Refusal('retry: --reason required (the error the worker hit), or --fresh to start over in a new session');
  }
  const { dir, feature, project } = openRun(this.feature);
  const state = readState(dir);
  const tasks = tasksOf(state);
  const { id, task, dispatch } = dispatchOf(tasks, 'retry', ref);
  const routing = factsOf(task, `tasks.${id}`)?.routing;
  if (!routing) {
    throw new Refusal(`retry: ${id} has no Routing in run.json (not created by team task)`);
  }
  // Default: the entry of the failed Dispatch, not the first one of the Task. Refused before anything is stopped.
  const catalog = flags.catalog || dispatch.catalog || routing.catalog;
  checkReviewTier(tasks, task.role, routingFor(project, task.role, catalog, routing.tier).tier);
  const listed = array(unknown)(object(orcaCall(['orchestration', 'task-list', '--run', runInfo(state).run])).tasks) ?? [];
  if (listed.map((t) => object(t)).some((t) => t.id === id && t.status === 'completed')) {
    throw new Refusal(`retry: ${id} is completed; a new round is team fix, rereview or start`);
  }
  const stopped = object(orcaCall(['orchestration', 'worker-stop', '--dispatch', dispatch.id]));
  say(`stopped ${dispatch.id}: ${text(stopped.state) || 'ok'}`);
  orcaCall(['orchestration', 'task-update', '--id', id, '--status', 'ready']);
  let next: string;
  try {
    // --catalog always starts a new worker, also for a round that ran on a reused terminal.
    next = dispatchTask(this.feature, id, { catalog });
  } catch (error) {
    if (!(error instanceof Launched)) {
      note(`team: Task ${id} is ready with no worker (${dispatch.id} was stopped). Cause fixed: team dispatch ${feature} ${id} --catalog ${catalog}`);
    }
    throw error;
  }
  appendFileSync(join(dir, 'handoff.md'), `- Retry: ${id} | ${dispatch.id} -> ${next} | ${catalog} | ${reason}\n`);
}
