// `team close`: checks every passed ticket is in the feature branch and closes the Run. It never merges into the base branch.
import { absent, worktreeOfTicket } from '../domain/integrate.ts';
import { type Effect, plan, refuse } from '../domain/plan.ts';
import type { Policy } from '../domain/policy.ts';
import type { Delivery, Worktree } from '../domain/snapshot.ts';
import { passed, type RunState, unmerged } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';

export type CloseInput = { readonly removeWorktree: boolean };

const closeBeforeGate2: Policy<CloseInput> = {
  id: 'close-before-gate2',
  severity: 'deny',
  // Once the Run is closed there is nothing for a policy to protect.
  check: ({ state }) =>
    !state.closed && state.gates.gate2 !== 'approved'
      ? {
          message: `the PO has not approved gate2 (it is ${'gate2' in state.gates ? state.gates.gate2 : 'not opened'})`,
          fix: 'team next lists what comes before it',
        }
      : undefined,
};

const workerRunning: Policy<CloseInput> = {
  id: 'worker-running',
  severity: 'deny',
  check: ({ state, tasks }) => {
    const running = tasks.filter(({ status }) => status === 'dispatched');
    return !state.closed && running.length > 0
      ? {
          message: `a worker still has ${running.map(({ id, title }) => `${id} (${title})`).join(', ')}`,
          fix: 'end the turn and wait for its team submit; if that worker is gone, stop it in Orca first',
        }
      : undefined;
  },
};

/** Why Git cannot say whether the branch has a passed ticket's work; undefined when it can. */
function unverifiable(state: RunState, delivery: Delivery, no: string): string | undefined {
  const work = delivery.tickets[no];
  if (!work) {
    return 'no report names the commit that passed';
  }
  return work.error ?? worktreeOfTicket(state, delivery, no)?.error;
}

const ticketNotIntegrated: Policy<CloseInput> = {
  id: 'ticket-not-integrated',
  severity: 'deny',
  check: ({ state, delivery }) => {
    if (state.closed || !delivery) {
      return;
    }
    const unverified = state.tickets
      .filter((ticket) => passed(ticket))
      .map(({ no }) => ({ no, why: delivery.head && unverifiable(state, delivery, no) }))
      .find(({ why }) => why);
    if (unverified) {
      return {
        message: `cannot verify that ticket ${unverified.no} is in ${delivery.branch}: ${unverified.why ?? ''}`,
        fix: 'repair what it names, or check the branch yourself',
      };
    }
    // Git, not only the record: the branch may have been moved back since.
    const missing = state.tickets.find((ticket) => unmerged(ticket, state.workspaces) || (passed(ticket) && absent(delivery, ticket.no)));
    if (missing) {
      return { message: `ticket ${missing.no} passed but is not in ${delivery.branch}`, fix: `team integrate --ticket ${missing.no}` };
    }
    // Later work in a worktree, which no check saw. A gone worktree has none.
    const ahead = state.tickets
      .filter((ticket) => passed(ticket))
      .map(({ no }) => ({ no, worktree: worktreeOfTicket(state, delivery, no) }))
      .find(({ worktree }) => worktree?.head && !worktree.merged);
    return ahead
      ? {
          message: `the worktree ${ahead.worktree?.path ?? ''} of ticket ${ahead.no} has commits that are not in ${delivery.branch}`,
          fix: `team dispatch builder --ticket ${ahead.no} to have them reviewed and merged`,
        }
      : undefined;
  },
};

type Removal = { readonly effects: readonly Effect[]; readonly notes: readonly string[] };
type Refusal = { readonly message: string; readonly fix: string };

/** Every ticket worktree still there, or why one of them cannot go. */
function removalOf(worktrees: readonly Worktree[]): Removal | Refusal {
  const present = worktrees.filter(({ head }) => head);
  const current = present.find(({ isCurrent }) => isCurrent);
  if (current) {
    // Orca stops the sessions of the worktree it removes, this command with them.
    return { message: `team close runs inside a worktree it would remove: ${current.path}`, fix: 'run team close from the main checkout' };
  }
  const dirty = present.find(({ changes }) => changes.length > 0);
  if (dirty) {
    return {
      message: `the worktree ${dirty.path} has uncommitted changes: ${dirty.changes.join(', ')}`,
      fix: 'commit or discard them there, or close without --remove-worktree',
    };
  }
  // What Git cannot read may hold work: it stays.
  const kept = worktrees.filter(({ error }) => error).map(({ path }) => `kept ${path}: Git cannot read it`);
  if (present.length === 0) {
    return { effects: [], notes: kept.length > 0 ? kept : ['no ticket worktree to remove'] };
  }
  return {
    effects: present.map(({ path, reports }): Effect => ({ kind: 'orca.removeWorktree', path, discardUntracked: reports })),
    notes: [...present.map(({ path }) => `removed ${path}`), ...kept],
  };
}

export const close: UseCase<CloseInput> = {
  name: 'close',
  policies: [closeBeforeGate2, workerRunning, ticketNotIntegrated],
  readsChanges: true,
  decide: ({ state, delivery }, { removeWorktree }) => {
    const { feature, runId, base } = state;
    if (!delivery) {
      throw new Error('team close: the snapshot has no delivery');
    }
    const { branch, head, worktrees } = delivery;
    if (state.closed) {
      const kept = removeWorktree ? worktrees.filter(({ head, error }) => head || error) : [];
      const unreadable = kept.filter(({ error }) => error).map(({ path }) => path);
      const repair = unreadable.length > 0 ? `inspect or repair ${unreadable.join(', ')}, then ` : '';
      return kept.length > 0
        ? refuse(
            `feature "${feature}" is already closed and kept its worktrees`,
            repair + kept.map(({ path }) => `orca worktree rm --worktree 'path:${path}'`).join(' && '),
          )
        : plan([]);
    }
    if (!head) {
      return refuse(`the feature branch ${branch} does not exist`, `git branch ${branch} ${base}, then team close again`);
    }
    const removal = removeWorktree ? removalOf(worktrees) : { effects: [], notes: [] };
    if ('message' in removal) {
      return refuse(removal.message, removal.fix);
    }
    return plan(
      [
        {
          type: 'run.closed',
          v: 1,
          feature,
          runId,
          actor: 'orchestrator',
          idemKey: `close:${feature}`,
          data: { merged: false, branch, commit: head, worktree_removed: removal.effects.length > 0 },
        },
      ],
      { effects: removal.effects, notes: [`${branch} is at ${head}`, ...removal.notes] },
    );
  },
};
