// What Git says about delivering the feature: its branch, and each ticket worktree against it.
import { field, type TeamEvent } from '../domain/events.ts';
import type { Delivery, Worktree } from '../domain/snapshot.ts';
import { dispatchedType } from '../domain/state.ts';
import type { Git } from '../ports/git.ts';
import type { Context } from './context.ts';

type Feature = { readonly branch: string; readonly head?: string };

/**
 * `worktree` is the one the command runs in. Undefined before `run.started`.
 * `changes`: also run `git status` in each worktree.
 */
export async function deliveryOf(
  git: Git,
  context: Pick<Context, 'mainCheckout' | 'worktree'>,
  events: readonly TeamEvent[],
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
  const worktrees = await Promise.all([...paths].map((path) => worktreeOf(git, context, { branch, head: feature?.head }, path, changes)));
  return { branch, ...feature, worktrees };
}

async function worktreeOf(
  git: Git,
  { mainCheckout, worktree }: Pick<Context, 'mainCheckout' | 'worktree'>,
  feature: Feature,
  path: string,
  withChanges: boolean,
): Promise<Worktree> {
  const head = await git.commit(path, 'HEAD');
  const lines = head && withChanges ? await git.changes(path) : [];
  const changes = lines.filter((line) => !/^\?\? "?\.team\//.test(line));
  // Both as Git names them: the recorded path may go through a symlink.
  const isCurrent = head !== undefined && withChanges && (await git.worktree(path)) === worktree;
  const found = { path, ...(head && { head }), isCurrent, changes, reports: changes.length < lines.length };
  if (!head || !feature.head) {
    return { ...found, merged: false, conflicts: false };
  }
  const base = await git.mergeBase(mainCheckout, feature.head, head);
  const merged = await git.isAncestor(mainCheckout, head, feature.head);
  const tree = merged ? undefined : await git.mergeTree(mainCheckout, feature.head, head);
  return { ...found, ...(base && { base }), merged, ...(tree && { tree }), conflicts: !merged && !tree };
}
