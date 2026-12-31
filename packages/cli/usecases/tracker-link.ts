// `team tracker link <ticket> <taskId>`: the ticket's tracker task exists already; its later ops target it.
import { teamOf } from '../domain/command.ts';
import { plan, refuse } from '../domain/plan.ts';
import { ticketNo } from '../domain/state.ts';
import { syncedEvent } from '../domain/tracker.ts';
import type { UseCase } from '../domain/use-case.ts';

export type TrackerLinkInput = { readonly ticket: string; readonly task: string };

export const trackerLink: UseCase<TrackerLinkInput> = {
  name: 'tracker link',
  takesClosedRun: true,
  policies: [],
  decide: ({ state, events }, { ticket, task }) => {
    const no = ticketNo(ticket);
    if (!state.tickets.some((known) => known.no === no)) {
      const planned = state.tickets.map((known) => known.no).join(', ');
      return refuse(`ticket ${no} is not in the plan`, planned ? `link one of: ${planned}` : 'approve gate1 with its --ticket flags first');
    }
    if (!task.trim()) {
      return refuse('the task id is empty', teamOf(state.feature)(`tracker link ${no} <taskId>`));
    }
    if (state.links[no] === task) {
      return plan([]);
    }
    return plan([syncedEvent(state, events, `link:${no}`, { task_id: task })]);
  },
};
