// What Git says about delivering the feature: its branch, and the worker worktree with the commits for it.
import { field, type TeamEvent } from '../domain/events.ts';
import type { Delivery } from '../domain/snapshot.ts';
import { workerWorktree } from '../domain/state.ts';
import type { Git } from '../ports/git.ts';

/** `cwd` is any place in the repository. Undefined before `run.started`. */
export async function deliveryOf(git: Git, cwd: string, events: readonly TeamEvent[]): Promise<Delivery | undefined> {
  const started = events.find(({ type }) => type === 'run.started');
  if (!started) {
    return undefined;
  }
  const branch = field(started, 'branch');
  const path = workerWorktree(events);
  const [feature, worker] = await Promise.all([git.findBranch(cwd, branch), path ? workerOf(git, path) : undefined]);
  if (!worker?.head || !feature) {
    return { branch, ...feature, ...(worker && { worker: { ...worker, delivered: false, fastForward: false } }) };
  }
  const [delivered, fastForward] = await Promise.all([git.isAncestor(cwd, worker.head, feature.head), git.isAncestor(cwd, feature.head, worker.head)]);
  return { branch, ...feature, worker: { ...worker, delivered, fastForward } };
}

async function workerOf(git: Git, path: string) {
  const head = await git.commit(path, 'HEAD');
  const lines = head ? await git.changes(path) : [];
  const changes = lines.filter((line) => !/^\?\? "?\.team\//.test(line));
  return { path, ...(head && { head }), changes, reports: changes.length < lines.length };
}
