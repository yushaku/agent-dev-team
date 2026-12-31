// `team integrate --ticket <NN>`: merges a passed ticket's branch into the feature branch. Commands that record do it themselves;
// this is for a ticket they could not merge then.
import { type Team, teamOf } from '../domain/command.ts';
import { absent, dueTickets, integration, type Obstacle } from '../domain/integrate.ts';
import { plan, refuse } from '../domain/plan.ts';
import { ticketNo } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';

export type IntegrateInput = { readonly ticket: string };

function refusal(team: Team, no: string, obstacle: Obstacle) {
  switch (obstacle.on) {
    case 'conflict': {
      return refuse(`ticket ${no} conflicts with the feature branch; nothing was merged`, team(`dispatch builder --ticket ${no}`));
    }
    case 'git': {
      return refuse(`Git cannot merge ticket ${no}: ${obstacle.error}`, `repair its history, or ${team(`dispatch builder --ticket ${no}`)}`);
    }
    case 'no-commit': {
      return refuse(`no report of ticket ${no} names the commit that passed`, team(`dispatch reviewer --ticket ${no}`));
    }
    case 'no-branch': {
      return refuse(`the feature branch ${obstacle.branch} does not exist`, `restore it, then ${team(`integrate --ticket ${no}`)}`);
    }
    case 'checked-out': {
      return refuse(
        `${obstacle.branch} is checked out at ${obstacle.at}`,
        `switch that worktree to another branch (git -C '${obstacle.at}' switch --detach), then ${team(`integrate --ticket ${no}`)}`,
      );
    }
  }
}

export const integrate: UseCase<IntegrateInput> = {
  name: 'integrate',
  policies: [],
  decide: ({ state, delivery }, input) => {
    const no = ticketNo(input.ticket);
    const team = teamOf(state.feature);
    const ticket = state.tickets.find((known) => known.no === no);
    if (ticket?.integrated !== undefined && !absent(delivery, no)) {
      return plan([]);
    }
    if (!delivery || !ticket || !dueTickets(state, delivery).includes(ticket)) {
      return refuse(`ticket ${no} is not waiting to be merged: it has not passed, or a worker is still on it`, `${team('next')} lists what to do`);
    }
    const step = integration(state, delivery, no);
    return 'on' in step ? refusal(team, no, step) : plan((made) => [step.record(made)], { effects: step.effects });
  },
};
