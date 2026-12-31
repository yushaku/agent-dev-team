// Bringing a passed ticket's branch into the feature branch: which tickets are due, what stands in the way, and the step itself.
import type { NewEvent } from './events.ts';
import { type Effect, integrateKey, type Made } from './plan.ts';
import type { Delivery, Worktree } from './snapshot.ts';
import { builder, holderOf, passed, type RunState, type TicketState, unmerged } from './state.ts';

/** The ticket's worktree; undefined when it was never dispatched or Git was not read. */
export const worktreeOfTicket = ({ workspaces }: Pick<RunState, 'workspaces'>, delivery: Delivery | undefined, no: string): Worktree | undefined =>
  delivery?.worktrees.find(({ path }) => path === workspaces[no]);

/** The ticket's worktree while no later ticket went on in it: only then are commits there past its pass its own. */
export function worktreeAhead(state: Pick<RunState, 'workspaces' | 'lastTicketIn'>, delivery: Delivery | undefined, no: string): Worktree | undefined {
  const worktree = worktreeOfTicket(state, delivery, no);
  return worktree && state.lastTicketIn[worktree.path] === no ? worktree : undefined;
}

/**
 * The commit the ticket passed at: what the earliest standing pass since its latest build named, so nothing a check did
 * not see goes in. Passes recorded without one (an older CLI) stand for the build's commit. '' when none was named.
 */
export function passedCommit({ reports, checkRoles }: RunState, no: string): string {
  const own = reports.filter(({ ticket }) => ticket === no);
  const build = own.findLast(({ role }) => role === builder);
  const since = own.slice(build ? own.indexOf(build) + 1 : 0).filter(({ role }) => checkRoles.includes(role));
  const named = new Map(since.map(({ role, commit }) => [role, commit]));
  return [...named.values()].find(Boolean) ?? build?.commit ?? '';
}

/** Git was read and the feature branch, which exists, lacks the ticket's commit. */
export const absent = (delivery: Delivery | undefined, no: string): boolean => Boolean(delivery?.head) && delivery?.tickets[no]?.merged === false;

export const conflicting = (delivery: Delivery | undefined, no: string): boolean => {
  const work = delivery?.tickets[no];
  return absent(delivery, no) && !work?.tree && !work?.error;
};

/**
 * Tickets to merge that nobody works on: passed and not recorded as merged, and with `delivery` also recorded ones the
 * branch no longer has. A worktree several tickets share (events of an older CLI) waits for all of them: its commits
 * hold their work too. A closed Run merges nothing more.
 */
export const dueTickets = (state: RunState, delivery?: Delivery): readonly TicketState[] =>
  (state.closed ? [] : state.tickets).filter(
    (ticket) =>
      (unmerged(ticket, state.workspaces) || (passed(ticket) && absent(delivery, ticket.no))) &&
      !ticket.lost &&
      !holderOf(state, ticket.no) &&
      state.tickets.every((other) => state.workspaces[other.no] !== state.workspaces[ticket.no] || passed(other)),
  );

export type Obstacle =
  | { readonly on: 'conflict' }
  | { readonly on: 'git'; readonly error: string }
  | { readonly on: 'no-commit' }
  | { readonly on: 'no-branch'; readonly branch: string }
  | { readonly on: 'checked-out'; readonly branch: string; readonly at: string };

type Step = { readonly effects: readonly Effect[]; readonly record: (made: Made) => NewEvent };

function integratedEvent({ feature, runId, integrations }: RunState, no: string, commit: string, head: string): NewEvent {
  // By how many records came before: a later merge is a new one, even of the same commits; a concurrent retry is not.
  const idemKey = `integrate:${feature}:${no}:${String(integrations.filter(({ ticket }) => ticket === no).length)}`;
  return { type: 'ticket.integrated', v: 1, feature, runId, actor: 'orchestrator', idemKey, data: { ticket: no, commit, head } };
}

/** The merge of the commit a ticket passed at into the feature branch, or what stands in its way. */
export function integration(state: RunState, delivery: Delivery, no: string): Step | Obstacle {
  const { branch, head: from, checkedOutAt } = delivery;
  const work = delivery.tickets[no];
  if (!from) {
    return { on: 'no-branch', branch };
  }
  if (!work) {
    return { on: 'no-commit' };
  }
  const { commit, merged, tree, error } = work;
  if (error) {
    return { on: 'git', error };
  }
  // Already there, e.g. a run that stopped between the merge and its record.
  if (merged) {
    return { effects: [], record: () => integratedEvent(state, no, from, commit) };
  }
  if (!tree) {
    return { on: 'conflict' };
  }
  // Moving only the ref would make that checkout look as if the merge were undone in it.
  if (checkedOutAt) {
    return { on: 'checked-out', branch, at: checkedOutAt };
  }
  const key = integrateKey(state.feature, no);
  return {
    effects: [{ kind: 'git.merge', key, branch, from, commit, tree, message: `merge: ticket ${no} into ${branch}` }],
    record: (made) => integratedEvent(state, no, made.get(key) ?? '', commit),
  };
}
