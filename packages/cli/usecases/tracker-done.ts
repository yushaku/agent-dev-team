// `team tracker done <op>`: records that the Orchestrator made the call of a pending op, so it is not listed again.
import { plan, refuse } from '../domain/plan.ts';
import { syncedEvent, trackerOps } from '../domain/tracker.ts';
import type { UseCase } from '../domain/use-case.ts';

export type TrackerDoneInput = { readonly op: string; readonly task?: string; readonly hours?: number };

export const trackerDone: UseCase<TrackerDoneInput> = {
  name: 'tracker done',
  policies: [],
  decide: ({ state, events, config, mainCheckout }, { op, task, hours }) => {
    const ops = trackerOps(state, config.tracker, mainCheckout);
    const found = ops.find(({ id }) => id === op);
    if (!found) {
      const pending = ops.map(({ id }) => id).join(', ');
      return refuse(`${op} is not pending`, pending ? `pending: ${pending}` : 'nothing is pending: team tracker pending');
    }
    if (found.takes === 'task' && !task?.trim()) {
      return refuse(`${op} needs the id of the task it made`, `team tracker done ${op} --task <the id ${found.tool} returned>`);
    }
    if (found.takes !== 'task' && task !== undefined) {
      return refuse(`${op} takes no --task`, `team tracker done ${op}; team tracker link ${found.ticket} <taskId> changes the link`);
    }
    const range = `team tracker done ${op} --hours <more than 0, at most 24>`;
    if (found.takes === 'hours' && hours === undefined) {
      return refuse(`${op} needs the hours to log`, range);
    }
    if (found.takes !== 'hours' && hours !== undefined) {
      return refuse(`${op} takes no --hours`, `team tracker done ${op}`);
    }
    // NaN, from a word, fails both.
    if (hours !== undefined && !(hours > 0 && hours <= 24)) {
      return refuse(`--hours ${String(hours)} is not in (0, 24]`, range);
    }
    return plan([syncedEvent(state, events, op, { ...(task && { task_id: task }), ...(hours !== undefined && { hours }) })]);
  },
};
