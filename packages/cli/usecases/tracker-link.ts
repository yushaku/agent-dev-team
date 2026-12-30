// `team tracker link <ticket> <taskId>`: the ticket's tracker task exists already; its later ops target it.
import { plan, refuse } from '../domain/plan.ts';
import { ticketNo } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';

export type TrackerLinkInput = { readonly ticket: string; readonly task: string };

export const trackerLink: UseCase<TrackerLinkInput> = {
  name: 'tracker link',
  policies: [],
  decide: ({ state, events }, { ticket, task }) => {
    const no = ticketNo(ticket);
    if (!state.tickets.some((known) => known.no === no)) {
      const planned = state.tickets.map((known) => known.no).join(', ');
      return refuse(`ticket ${no} is not in the plan`, planned ? `link one of: ${planned}` : 'approve gate1 with its --ticket flags first');
    }
    if (!task.trim()) {
      return refuse('the task id is empty', `team tracker link ${no} <taskId>`);
    }
    if (state.links[no] === task) {
      return plan([]);
    }
    const op = `link:${no}`;
    // A link may change, also back: each change is a step of its own.
    const before = events.filter(({ type, data }) => type === 'tracker.synced' && data.op === op).length;
    return plan([
      {
        type: 'tracker.synced',
        v: 1,
        feature: state.feature,
        runId: state.runId,
        actor: 'orchestrator',
        idemKey: `tracker:${state.feature}:${op}${before > 0 ? `:${String(before)}` : ''}`,
        data: { op, task_id: task },
      },
    ]);
  },
};
