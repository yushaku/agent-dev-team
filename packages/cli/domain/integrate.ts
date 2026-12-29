// Bringing a passed ticket's branch into the feature branch: which tickets are due, what stands in the way, and the step itself.
import type { NewEvent } from './events.ts';
import { type Effect, integrateKey, type Made } from './plan.ts';
import type { Delivery, Worktree } from './snapshot.ts';
import { builder, holderOf, passed, type RunState, type TicketState, unmerged } from './state.ts';

/** The ticket's worktree; undefined when it was never dispatched or Git was not read. */
export const worktreeOfTicket = ({ workspaces }: Pick<RunState, 'workspaces'>, delivery: Delivery | undefined, no: string): Worktree | undefined =>
  delivery?.worktrees.find(({ path }) => path === workspaces[no]);

/**
 * Unmerged tickets nobody works on. A worktree several tickets share (events of an older CLI) waits for all of them:
 * its HEAD has their work too. A closed Run merges nothing more.
 */
export const dueTickets = (state: RunState): readonly TicketState[] =>
  (state.closed ? [] : state.tickets).filter(
    (ticket) =>
      unmerged(ticket, state.workspaces) &&
      !ticket.lost &&
      !holderOf(state, ticket.no) &&
      state.tickets.every((other) => state.workspaces[other.no] !== state.workspaces[ticket.no] || passed(other)),
  );

export type Obstacle =
  | { readonly on: 'conflict' }
  | { readonly on: 'gone'; readonly path: string }
  | { readonly on: 'no-branch'; readonly branch: string }
  | { readonly on: 'checked-out'; readonly branch: string; readonly at: string };

type Step = { readonly effects: readonly Effect[]; readonly record: (made: Made) => NewEvent };

export function integratedEvent({ feature, runId }: RunState, no: string, key: string, commit: string, head: string): NewEvent {
  return { type: 'ticket.integrated', v: 1, feature, runId, actor: 'orchestrator', idemKey: key, data: { ticket: no, commit, head } };
}

/** The key of this ticket's latest build: a new build is integrated again. */
export function keyOf({ feature, reports }: RunState, no: string): string {
  const build = reports.findLast((report) => report.ticket === no && report.role === builder);
  return integrateKey(feature, no, build?.seq ?? 0);
}

/** The merge of a ticket's HEAD into the feature branch, or what stands in its way. */
export function integration(state: RunState, delivery: Delivery, no: string): Step | Obstacle {
  const { branch, head: from, checkedOutAt } = delivery;
  const worktree = worktreeOfTicket(state, delivery, no);
  if (!from) {
    return { on: 'no-branch', branch };
  }
  if (!worktree?.head) {
    return { on: 'gone', path: state.workspaces[no] ?? '' };
  }
  const { head, merged, tree } = worktree;
  const key = keyOf(state, no);
  // Already there, e.g. a run that stopped between the merge and its record.
  if (merged) {
    return { effects: [], record: () => integratedEvent(state, no, key, from, head) };
  }
  if (!tree) {
    return { on: 'conflict' };
  }
  // Moving only the ref would make that checkout look as if the merge were undone in it.
  if (checkedOutAt) {
    return { on: 'checked-out', branch, at: checkedOutAt };
  }
  return {
    effects: [{ kind: 'git.merge', key, branch, from, commit: head, tree, message: `merge: ticket ${no} into ${branch}` }],
    record: (made) => integratedEvent(state, no, key, made.get(key) ?? '', head),
  };
}
