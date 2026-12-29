// `team close`: fast-forwards the feature branch to the worker worktree's commits and closes the Run. It never merges into the base branch.
import { field } from '../domain/events.ts';
import { type Effect, plan, refuse } from '../domain/plan.ts';
import type { Policy } from '../domain/policy.ts';
import type { Delivery } from '../domain/snapshot.ts';
import type { RunState } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';

export type CloseInput = { readonly removeWorktree: boolean };

/** Without a Run, or once it is closed, there is nothing for a policy to protect. */
const isOpen = ({ runId, closed }: RunState): boolean => runId !== '-' && !closed;

const closeBeforeGate2: Policy<CloseInput> = {
  id: 'close-before-gate2',
  severity: 'deny',
  check: ({ state }) =>
    isOpen(state) && state.gates.gate2 !== 'approved'
      ? {
          message: `the PO has not approved gate2 (it is ${'gate2' in state.gates ? state.gates.gate2 : 'not opened'})`,
          fix: 'team status prints the step before it',
        }
      : undefined,
};

const workerRunning: Policy<CloseInput> = {
  id: 'worker-running',
  severity: 'deny',
  check: ({ state, tasks }) => {
    const running = tasks.filter(({ status }) => status === 'dispatched');
    return isOpen(state) && running.length > 0
      ? {
          message: `a worker still has ${running.map(({ id, title }) => `${id} (${title})`).join(', ')}`,
          fix: 'end the turn and wait for its team submit; if that worker is gone, stop it in Orca first',
        }
      : undefined;
  },
};

/** Without it nobody can tell whether its commits reached the feature branch. */
const workerWorktreeGone: Policy<CloseInput> = {
  id: 'worker-worktree-gone',
  severity: 'deny',
  check: ({ state, delivery }) =>
    isOpen(state) && delivery?.worker && !delivery.worker.head
      ? {
          message: `the worker worktree ${delivery.worker.path} is gone; commits that are not on ${delivery.branch} would be left behind`,
          fix: `check that ${delivery.branch} has the work (team log lists the reported commits)`,
        }
      : undefined,
};

type Refusal = { readonly message: string; readonly fix: string };
type Worker = NonNullable<Delivery['worker']> & { readonly head: string };

/** The worker worktree, when there is one and it still exists. */
const presentWorker = ({ worker }: Delivery): Worker | undefined => (worker?.head ? { ...worker, head: worker.head } : undefined);

/** Why the branch at `from` cannot be moved to the worker's HEAD, or undefined. */
function moveProblem({ branch, checkedOutAt }: Delivery, from: string, { path, head, fastForward }: Worker): Refusal | undefined {
  if (!fastForward) {
    return {
      message: `${branch} (${from}) does not fast-forward to the worker worktree's HEAD (${head})`,
      fix: `in ${path}, git merge ${branch} (or git rebase ${branch}), then team close again`,
    };
  }
  // Moving only the ref would make that checkout look as if the new commits were undone in it.
  return checkedOutAt
    ? { message: `${branch} is checked out at ${checkedOutAt}`, fix: `git -C '${checkedOutAt}' merge --ff-only ${head}, then team close again` }
    : undefined;
}

type Move = { readonly effects: readonly Effect[]; readonly commit: string; readonly note: string };

/** The feature branch to the worker's commits; it stays when it has them, or when there is no worker worktree. */
function moveOf(delivery: Delivery, worker: Worker | undefined, base: string): Move | Refusal {
  const { branch, head: from } = delivery;
  if (!from) {
    return { message: `the feature branch ${branch} does not exist`, fix: `git branch ${branch} ${worker?.head ?? base}, then team close again` };
  }
  if (!worker || worker.delivered) {
    return { effects: [], commit: from, note: `${branch} stays at ${from}` };
  }
  const { head: to } = worker;
  return moveProblem(delivery, from, worker) ?? { effects: [{ kind: 'git.moveBranch', branch, from, to }], commit: to, note: `${branch} moved to ${to}` };
}

type Removal = { readonly effects: readonly Effect[]; readonly notes: readonly string[] };

function removalOf(worker: Worker | undefined): Removal | Refusal {
  if (!worker) {
    return { effects: [], notes: ['no worker worktree to remove'] };
  }
  const { path, isCurrent, changes, reports } = worker;
  if (isCurrent) {
    // Orca stops the sessions of the worktree it removes, this command with them.
    return { message: `team close runs inside the worktree it would remove: ${path}`, fix: 'run team close from the main checkout' };
  }
  return changes.length > 0
    ? {
        message: `the worker worktree ${path} has uncommitted changes: ${changes.join(', ')}`,
        fix: 'commit or discard them there, or close without --remove-worktree',
      }
    : { effects: [{ kind: 'orca.removeWorktree', path, discardUntracked: reports }], notes: [`removed ${path}`] };
}

export const close: UseCase<CloseInput> = {
  name: 'close',
  policies: [closeBeforeGate2, workerRunning, workerWorktreeGone],
  readsDelivery: true,
  decide: ({ state, events, delivery }, { removeWorktree }) => {
    const { feature, runId } = state;
    const started = events.find(({ type }) => type === 'run.started');
    if (!delivery || !started) {
      return refuse(`feature "${feature}" has no Run`, 'pass --feature <f>; team log --feature <f> shows what a feature recorded');
    }
    const worker = presentWorker(delivery);
    if (state.closed) {
      return removeWorktree && worker
        ? refuse(`feature "${feature}" is already closed and kept its worktree`, `orca worktree rm --worktree 'path:${worker.path}'`)
        : plan([]);
    }
    const move = moveOf(delivery, worker, field(started, 'base'));
    if ('message' in move) {
      return refuse(move.message, move.fix);
    }
    const removal = removeWorktree ? removalOf(worker) : { effects: [], notes: [] };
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
          data: { merged: false, branch: delivery.branch, commit: move.commit, worktree_removed: removal.effects.length > 0 },
        },
      ],
      { effects: [...move.effects, ...removal.effects], notes: [move.note, ...removal.notes] },
    );
  },
};
