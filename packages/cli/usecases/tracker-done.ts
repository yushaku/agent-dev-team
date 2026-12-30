// `team tracker done <op>`: records that the Orchestrator made the call of a pending op, so it is not listed again.
import { plan, refuse } from '../domain/plan.ts';
import { trackerOps } from '../domain/tracker.ts';
import type { UseCase } from '../domain/use-case.ts';

export type TrackerDoneInput = { readonly op: string; readonly task?: string };

export const trackerDone: UseCase<TrackerDoneInput> = {
  name: 'tracker done',
  policies: [],
  decide: ({ state, config, mainCheckout }, { op, task }) => {
    const ops = trackerOps(state, config.tracker, mainCheckout);
    const found = ops.find(({ id }) => id === op);
    if (!found) {
      const pending = ops.map(({ id }) => id).join(', ');
      return refuse(`${op} is not pending`, pending ? `pending: ${pending}` : 'nothing is pending: team tracker pending');
    }
    if (found.makesTask && !task) {
      return refuse(`${op} needs the id of the task it made`, `team tracker done ${op} --task <the id ${found.tool} returned>`);
    }
    if (!found.makesTask && task !== undefined) {
      return refuse(`${op} takes no --task`, `team tracker done ${op}; team tracker link ${found.ticket} <taskId> changes the link`);
    }
    return plan([
      {
        type: 'tracker.synced',
        v: 1,
        feature: state.feature,
        runId: state.runId,
        actor: 'orchestrator',
        idemKey: `tracker:${state.feature}:${op}`,
        data: { op, ...(task && { task_id: task }) },
      },
    ]);
  },
};
