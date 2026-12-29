// What Git says about delivering the feature: its branch, each ticket worktree, and each ticket's commit against the branch.
import { stat } from 'node:fs/promises';
import { field, type TeamEvent } from '../domain/events.ts';
import { passedCommit } from '../domain/integrate.ts';
import type { Delivery, TicketWork, Worktree } from '../domain/snapshot.ts';
import { dispatchedType, passed, type RunState, type TicketState } from '../domain/state.ts';
import type { Git } from '../ports/git.ts';
import type { Context } from './context.ts';

/**
 * `state` is folded from `events`. `worktree` is the one the command runs in. Undefined before `run.started`.
 * `changes`: also run `git status` in each worktree.
 */
export async function deliveryOf(
  git: Git,
  context: Pick<Context, 'mainCheckout' | 'worktree'>,
  events: readonly TeamEvent[],
  state: RunState,
  changes: boolean,
): Promise<Delivery | undefined> {
  const started = events.find(({ type }) => type === 'run.started');
  if (!started) {
    return undefined;
  }
  const branch = field(started, 'branch');
  const paths = new Set(events.filter(({ type }) => type === dispatchedType).map((event) => field(event, 'workspace')));
  paths.delete('');
  const feature = await git.findBranch(context.mainCheckout, branch);
  const worktrees = await Promise.all([...paths].map((path) => worktreeOf(git, context, feature?.head, path, changes)));
  const tickets = await Promise.all(state.tickets.map((ticket) => workOf(git, context.mainCheckout, feature?.head, state, ticket, worktrees)));
  return { branch, ...feature, worktrees, tickets: Object.fromEntries(tickets.flat()) };
}

async function worktreeOf(
  git: Git,
  { mainCheckout, worktree }: Pick<Context, 'mainCheckout' | 'worktree'>,
  tip: string | undefined,
  path: string,
  withChanges: boolean,
): Promise<Worktree> {
  try {
    return await readWorktree(git, { mainCheckout, worktree }, tip, path, withChanges);
  } catch (error) {
    // One worktree must not stop the commands of the other tickets.
    return { path, merged: false, isCurrent: false, changes: [], reports: false, error: oneLine(error) };
  }
}

const oneLine = (error: unknown): string => (error as Error).message.replaceAll(/\s+/g, ' ').trim();

async function readWorktree(
  git: Git,
  { mainCheckout, worktree }: Pick<Context, 'mainCheckout' | 'worktree'>,
  tip: string | undefined,
  path: string,
  withChanges: boolean,
): Promise<Worktree> {
  // A removed worktree holds nothing; one that is there with no readable HEAD may hold work.
  if (!(await isThere(path))) {
    return { path, merged: false, isCurrent: false, changes: [], reports: false };
  }
  const head = await git.commit(path, 'HEAD');
  if (!head) {
    throw new Error('HEAD cannot be read');
  }
  const lines = withChanges ? await git.changes(path) : [];
  const changes = lines.filter((line) => !/^\?\? "?\.team\//.test(line));
  // Both as Git names them: the recorded path may go through a symlink.
  const isCurrent = withChanges && (await git.worktree(path)) === worktree;
  const merged = tip !== undefined && (await git.isAncestor(mainCheckout, head, tip));
  return { path, head, merged, isCurrent, changes, reports: changes.length < lines.length };
}

async function isThere(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function workOf(
  git: Git,
  cwd: string,
  tip: string | undefined,
  state: RunState,
  ticket: TicketState,
  worktrees: readonly Worktree[],
): Promise<[string, TicketWork][]> {
  const path = state.workspaces[ticket.no];
  const commit = passed(ticket) ? passedCommit(state, ticket.no) : worktrees.find((worktree) => worktree.path === path)?.head;
  if (!commit) {
    return [];
  }
  if (!tip) {
    return [[ticket.no, { commit, merged: false }]];
  }
  try {
    const base = await git.mergeBase(cwd, tip, commit);
    const merged = await git.isAncestor(cwd, commit, tip);
    const tree = merged ? undefined : await git.mergeTree(cwd, tip, commit);
    return [[ticket.no, { commit, merged, ...(base && { base }), ...(tree && { tree }) }]];
  } catch (error) {
    // One ticket's history must not stop the commands of the others.
    return [[ticket.no, { commit, merged: false, error: oneLine(error) }]];
  }
}
