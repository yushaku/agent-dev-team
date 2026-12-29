// `team integrate --ticket <NN>`: merges a passed ticket's branch into the feature branch. Commands that record do it themselves;
// this is for a ticket they could not merge then.
import { dueTickets, integratedEvent, integration, keyOf, type Obstacle, worktreeOfTicket } from '../domain/integrate.ts';
import { plan, refuse } from '../domain/plan.ts';
import type { Policy } from '../domain/policy.ts';
import { ticketNo, unmerged } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';

export type IntegrateInput = { readonly ticket: string };

/** Without it nobody can tell whether its commits reached the feature branch. */
const workerWorktreeGone: Policy<IntegrateInput> = {
  id: 'worker-worktree-gone',
  severity: 'deny',
  check: ({ state, delivery }, input) => {
    const no = ticketNo(input.ticket);
    const worktree = worktreeOfTicket(state, delivery, no);
    const ticket = state.tickets.find((known) => known.no === no);
    return ticket && unmerged(ticket, state.workspaces) && worktree && !worktree.head
      ? {
          message: `the worktree ${worktree.path} of ticket ${no} is gone; commits that are not on ${delivery?.branch ?? ''} would be left behind`,
          fix: `merge its branch into ${delivery?.branch ?? ''} by hand`,
        }
      : undefined;
  },
};

function refusal(no: string, obstacle: Exclude<Obstacle, { on: 'gone' }>) {
  switch (obstacle.on) {
    case 'conflict': {
      return refuse(`ticket ${no} conflicts with the feature branch; nothing was merged`, `team dispatch builder --ticket ${no}`);
    }
    case 'no-branch': {
      return refuse(`the feature branch ${obstacle.branch} does not exist`, `restore it, then team integrate --ticket ${no}`);
    }
    case 'checked-out': {
      return refuse(
        `${obstacle.branch} is checked out at ${obstacle.at}`,
        `switch that worktree to another branch (git -C '${obstacle.at}' switch --detach), then team integrate --ticket ${no}`,
      );
    }
  }
}

export const integrate: UseCase<IntegrateInput> = {
  name: 'integrate',
  policies: [workerWorktreeGone],
  decide: ({ state, delivery }, input) => {
    const no = ticketNo(input.ticket);
    const ticket = state.tickets.find((known) => known.no === no);
    if (ticket?.integrated !== undefined) {
      return plan([]);
    }
    if (!delivery || !ticket || !dueTickets(state).includes(ticket)) {
      return refuse(`ticket ${no} is not waiting to be merged: it has not passed, or a worker is still on it`, 'team next lists what to do');
    }
    const step = integration(state, delivery, no);
    if (!('on' in step)) {
      return plan((made) => [step.record(made)], { effects: step.effects });
    }
    // Gone and past its policy: the caller merged it by hand.
    return step.on === 'gone' ? plan([integratedEvent(state, no, keyOf(state, no), delivery.head ?? '', '')]) : refusal(no, step);
  },
};
