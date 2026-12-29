// Everything a use case decides on. The shell loads it; use cases never fetch.
import type { ProjectConfig } from './config.ts';
import type { TeamEvent } from './events.ts';
import type { RunState } from './state.ts';

type TaskStatus = 'pending' | 'ready' | 'dispatched' | 'completed' | 'failed' | 'blocked';

/** A Task as Orca reports it now (`task-list`); Orca owns it. Its role and ticket come from team's own events. */
export type OrcaTask = {
  readonly id: string;
  readonly status: TaskStatus;
  readonly title: string;
};

/** A Dispatch's worker as `worker-list` reports it now. */
export type OrcaWorker = {
  readonly taskId: string;
  readonly dispatchId: string;
  readonly state: string;
  /** What Orca says needs someone, e.g. `approval`, `input`. */
  readonly attention: readonly string[];
};

/** A worker's question nobody has answered. */
export type OrcaQuestion = { readonly id: string; readonly dispatchId: string };

/** A permission prompt still open; `id` is what `deny --prompt` takes. `approvable`: Orca offers the coordinator `approve`. */
export type OrcaPrompt = { readonly id: string; readonly dispatchId: string; readonly title: string; readonly approvable: boolean };

/** What Orca says of the Run now. Workers newest first. */
export type OrcaView = {
  readonly tasks: readonly OrcaTask[];
  readonly workers: readonly OrcaWorker[];
  readonly questions: readonly OrcaQuestion[];
  readonly prompts: readonly OrcaPrompt[];
};

/** A worktree tickets were dispatched in, as Git has it now. */
export type Worktree = {
  readonly path: string;
  /** Absent when the worktree is gone; the rest then says nothing. */
  readonly head?: string;
  /** The feature branch already has `head`. */
  readonly merged: boolean;
  /** The command runs inside it. */
  readonly isCurrent: boolean;
  /** Uncommitted, as `git status --porcelain` prints them, without the untracked `.team/` files; only for `readsChanges`. */
  readonly changes: readonly string[];
  /** It has untracked `.team/` files. */
  readonly reports: boolean;
  /** Why Git could not read it, on one line; `head` is then absent and the rest says nothing. */
  readonly error?: string;
};

/** A dispatched ticket's commit against the feature branch: the one its checks passed, else its worktree's HEAD. */
export type TicketWork = {
  readonly commit: string;
  /** The feature branch already has `commit`. */
  readonly merged: boolean;
  /** The tree of `commit` merged into the feature branch; absent when `merged`, on a conflict, or without the branch. */
  readonly tree?: string;
  /** The last commit of the feature branch that `commit` has. */
  readonly base?: string;
  /** Why Git could not compare them, on one line; the rest then says nothing. Only this ticket is held up. */
  readonly error?: string;
};

/** The feature branch, the ticket worktrees and each ticket's work. */
export type Delivery = {
  readonly branch: string;
  /** Absent when the branch does not exist. */
  readonly head?: string;
  /** The worktree that has the branch checked out. */
  readonly checkedOutAt?: string;
  readonly worktrees: readonly Worktree[];
  /** By ticket number; none for a ticket with no commit to compare. */
  readonly tickets: Readonly<Partial<Record<string, TicketWork>>>;
};

export type Snapshot = {
  readonly state: RunState;
  /** The feature's events in `seq` order: what `state` was folded from. */
  readonly events: readonly TeamEvent[];
  readonly tasks: readonly OrcaTask[];
  /** Once the feature has a Run. */
  readonly delivery?: Delivery;
  readonly worktree: string;
  /** Planned ticket paths are relative to it. */
  readonly mainCheckout: string;
  /** The team repo's main checkout: its store holds the inbox. */
  readonly teamHome: string;
  readonly branch: string;
  readonly config: ProjectConfig;
  /** The absolute path of the running CLI, for a worker to call. */
  readonly teamBin: string;
  /** Holds `team-<role>/SKILL.md`. */
  readonly skillsDir: string;
};
