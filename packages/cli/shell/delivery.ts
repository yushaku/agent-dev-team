// What Git says about delivering the feature: its branch, and the worker worktree with the commits for it.
import { field, type TeamEvent } from '../domain/events.ts';
import type { Delivery } from '../domain/snapshot.ts';
import { workerWorktree } from '../domain/state.ts';
import type { Git } from '../ports/git.ts';
import type { Context } from './context.ts';

/** `worktree` is the one the command runs in. Undefined before `run.started`. */
export async function deliveryOf(
  git: Git,
  { mainCheckout: cwd, worktree }: Pick<Context, 'mainCheckout' | 'worktree'>,
  events: readonly TeamEvent[],
): Promise<Delivery | undefined> {
  const started = events.find(({ type }) => type === 'run.started');
  if (!started) {
    return undefined;
  }
  const branch = field(started, 'branch');
  const path = workerWorktree(events);
  const [feature, worker] = await Promise.all([git.findBranch(cwd, branch), path ? workerOf(git, path, worktree) : undefined]);
  if (!worker?.head || !feature) {
    return { branch, ...feature, ...(worker && { worker: { ...worker, delivered: false, fastForward: false } }) };
  }
  const [delivered, fastForward] = await Promise.all([git.isAncestor(cwd, worker.head, feature.head), git.isAncestor(cwd, feature.head, worker.head)]);
  return { branch, ...feature, worker: { ...worker, delivered, fastForward } };
}

async function workerOf(git: Git, path: string, worktree: string) {
  const head = await git.commit(path, 'HEAD');
  const lines = head ? await git.changes(path) : [];
  const changes = lines.filter((line) => !/^\?\? "?\.team\//.test(line));
  // Both as Git names them: the recorded path may go through a symlink.
  const isCurrent = head !== undefined && (await git.worktree(path)) === worktree;
  return { path, isCurrent, ...(head && { head }), changes, reports: changes.length < lines.length };
}
