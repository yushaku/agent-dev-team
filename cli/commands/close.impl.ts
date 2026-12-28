// After the PO accepted: optional merge into the base branch (then bin/setup, for the team repo), release of the workers, board, optional worktree removal.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { runVerify } from '../checks/verify.ts';
import { array, object, text, unknown } from '../config/json.ts';
import type { Project } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { gateRecords } from '../state/gates.ts';
import { deliveryLock } from '../state/lock.ts';
import { branchOf, dirtyOf, gitIn, isAncestor } from '../state/repo.ts';
import { runInfo, type Task, tasksOf, withTask } from '../state/run.ts';
import { openRuns, readState, real, updateState } from '../state/store.ts';
import { hideLinks } from '../workspace/links.ts';
import { tryBoard } from './board.impl.ts';
import type { CloseFlags } from './close.spec.ts';
import type { Context } from './context.ts';
import { openRun } from './feature.ts';
import { say } from './output.ts';

type Checkouts = { main: string; path: string; branch: string; base: string };

function checkRemovable({ main, path }: Checkouts, links: string[]) {
  if (real(path) === real(main)) {
    throw new Refusal('close: the workspace is the main checkout (init --here); nothing to remove');
  }
  if (`${real(process.cwd())}/`.startsWith(`${real(path)}/`)) {
    throw new Refusal(`close: run from outside ${path} to remove it`);
  }
  hideLinks(path, links);
  const dirty = dirtyOf(path);
  if (dirty.length > 0) {
    throw new Refusal(`close: ${path} has uncommitted changes (${dirty.slice(0, 5).join(',')}); commit or ask the PO first`);
  }
}

/** `git` decides whether the branch is gone (an error decides nothing); the reason is what Orca reported, else what git knows. */
function removeWorktree({ main, path, branch, base }: Checkouts, deleteBranch: boolean) {
  const head = branchOf(path);
  const own = head === 'HEAD' ? branch : head; // detached: the Run's branch
  const receipt = object(orcaCall(['worktree', 'rm', '--worktree', `path:${path}`, ...(deleteBranch ? ['--delete-branch'] : [])]));
  if (!deleteBranch) {
    say(`removed ${path}`);
    return;
  }
  // show-ref --exists: 0 the ref is there, 2 it is not, else git could not look (--verify says 1 for an unreadable ref too).
  const ref = gitIn(main, 'show-ref', '--exists', `refs/heads/${own}`);
  if (ref.status === 2) {
    say(`removed ${path} and its branch`);
    return;
  }
  const outcome = text(receipt.branchDeleteOutcome) && `Orca: ${text(receipt.branchDeleteOutcome)}`;
  if (ref.status !== 0) {
    const error = ref.stderr.trim() || ref.error?.message;
    say(`removed ${path}; unknown whether branch ${own} was deleted${outcome ? ` (${outcome})` : ''}: git failed in ${main}: ${error ?? 'no output'}`);
    return;
  }
  // merge-base --is-ancestor: only 1 means not merged.
  const unmerged = gitIn(main, 'merge-base', '--is-ancestor', own, base).status === 1 && `not merged into ${base}`;
  const reason = [outcome, unmerged].filter(Boolean).join('; ');
  say(`removed ${path}; branch ${own} was kept${reason ? ` (${reason})` : ''}`);
}

/** A merge into the team repo that touched what bin/setup installs or links runs it again. */
function setupAfterMerge({ main, branch, base }: Checkouts) {
  // The commit that brought the branch into base, also when an earlier close made it.
  const [merge] = gitIn(main, 'log', '--first-parent', '--merges', '--ancestry-path', '--reverse', '--format=%H', `${branch}..${base}`).stdout.split('\n');
  if (!merge || gitIn(main, 'diff', '--quiet', `${merge}^1`, merge, '--', 'cli', 'bin', 'skills').status === 0) {
    return;
  }
  const setup = join(main, 'bin', 'setup');
  const had = (file: string) => gitIn(main, 'cat-file', '-e', `${merge}^1:${file}`).status === 0;
  if (!existsSync(setup) && had('bin/team') && had('bin/setup')) {
    throw new Refusal(`close --merge: the merge removed bin/setup from ${main}; the merge is kept, nothing closed`);
  }
  if (!existsSync(join(main, 'bin', 'team')) || !existsSync(setup)) {
    return;
  }
  const r = spawnSync(setup, { cwd: main, encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Refusal(
      `${r.stdout}${r.stderr}team: close --merge: bin/setup failed in ${main} (${r.error?.message ?? `exit ${String(r.status)}`}); the merge is kept, nothing closed`,
    );
  }
  say(`${r.stdout.trim()}\nsetup: bin/setup ran in ${main}`);
}

/** Merges the feature branch and verifies the result; a conflict leaves the base branch as it was. */
async function mergeInto({ main, path, branch, base }: Checkouts, project: Project, log: string) {
  if (real(path) === real(main)) {
    throw new Refusal('close --merge: the workspace is the main checkout (init --here); merge it yourself');
  }
  const current = branchOf(main);
  if (current !== base) {
    throw new Refusal(`close --merge: ${main} is on ${current}, not ${base}`);
  }
  if (gitIn(main, 'status', '--porcelain', '--untracked-files=no').stdout.trim()) {
    throw new Refusal(`close --merge: ${main} has uncommitted changes`);
  }
  if (dirtyOf(path).length > 0) {
    throw new Refusal(`close --merge: ${path} has uncommitted changes`);
  }
  if (isAncestor(main, branch, base)) {
    say(`merge: ${branch} already in ${base}`);
  } else {
    const merged = gitIn(main, 'merge', '--no-ff', '--no-edit', '-q', branch);
    if (merged.status !== 0) {
      gitIn(main, 'merge', '--abort');
      throw new Refusal(`${merged.stdout}${merged.stderr}team: close --merge: conflict merging ${branch} into ${base}; merge aborted, nothing closed`);
    }
    say(`merge: ${gitIn(main, 'log', '-1', '--format=%h %s').stdout.trim()}`);
  }
  // Before verify, which may need what setup installs.
  setupAfterMerge({ main, path, branch, base });
  if (!(await runVerify(project, main, log))) {
    throw new Refusal(
      `close --merge: verify failed on ${base} after the merge commit; nothing closed. Fix forward, or undo with git -C ${main} reset --hard ORIG_HEAD (PO call).`,
    );
  }
}

type Running = { id: string; role: string; dispatch: string };

/** The Tasks of run.json a worker is on now, each with the Dispatch Orca has live: run.json may have missed it. */
function inFlight(run: string, tasks: [string, Task][]): Running[] {
  const listed = array(unknown)(object(orcaCall(['orchestration', 'task-list', '--run', run])).tasks);
  if (!listed) {
    throw new Refusal('close: orca orchestration task-list returned no tasks; cannot tell which workers are running');
  }
  // `dispatched` is Orca's status for a Task in progress.
  const live = new Map(listed.map((t) => object(t)).flatMap((t) => (t.status === 'dispatched' ? [[text(t.id), text(t.dispatchId)]] : [])));
  return tasks.flatMap(([id, { role }]) => (live.has(id) ? [{ id, role, dispatch: live.get(id) ?? '' }] : []));
}

const named = (tasks: Running[]) => tasks.map(({ id, role }) => `${id} (${role})`).join(', ');

function refuseInFlight(running: Running[], stop: boolean) {
  if (!stop && running.length > 0) {
    throw new Refusal(`close: workers still running: ${named(running)}; wait for their worker_done, or team close --stop-workers`);
  }
  const unnamed = running.filter(({ dispatch }) => !dispatch);
  if (unnamed.length > 0) {
    throw new Refusal(`close: orca lists no dispatchId for ${named(unnamed)}; stop it by hand (orca orchestration worker-stop) first`);
  }
}

/**
 * Marks the Task cancelled on this Dispatch, so status expects no report from it. One run.json never got is added,
 * so that a later close still releases it.
 */
function record(dir: string, id: string, dispatch: string) {
  updateState(dir, (latest) => {
    const all = tasksOf(latest);
    const dispatches = all.find(([key]) => key === id)?.[1].dispatches ?? [];
    if (dispatches.some((d) => d.id === dispatch)) {
      return withTask(latest, id, { cancelled: dispatch });
    }
    const n = Math.max(0, ...all.flatMap(([, t]) => t.dispatches.map((d) => d.n ?? 0))) + 1;
    return withTask(latest, id, { cancelled: dispatch, dispatches: [...dispatches, { id: dispatch, n }] });
  });
}

/** Stops each live Dispatch and cancels its Task, so a rerun of close does not find it running. */
function stopWorkers(dir: string, running: Running[]) {
  for (const { id, role, dispatch } of running) {
    const stopped = object(orcaCall(['orchestration', 'worker-stop', '--dispatch', dispatch]));
    record(dir, id, dispatch);
    say(`stopped ${dispatch} (${id} ${role}): ${text(stopped.state) || 'ok'}`);
    orcaCall(['orchestration', 'task-update', '--id', id, '--status', 'failed', '--result', 'cancelled']);
  }
}

/** Everything close does, under the delivery lock: run.json is read and gate2 refused first, whatever the flags. */
async function closeRun(feature: string, dir: string, project: Project, flags: CloseFlags) {
  const { merge = false, 'remove-worktree': remove = false, 'delete-branch': deleteBranch = false, 'stop-workers': stop = false } = flags;
  const state = readState(dir);
  const gate2 = gateRecords(state).find((g) => g.name === 'gate2' && g.status === 'open');
  if (gate2) {
    throw new Refusal(`close: gate2 is open (${gate2.id}); the PO decides first: team gate resolve gate2 --answer "<answer>"`);
  }
  if (deleteBranch && !remove) {
    throw new Refusal('close: --delete-branch needs --remove-worktree');
  }
  const info = runInfo(state);
  const checkouts = { ...info, base: text(object(state.workspace).base) || project.base };
  const running = inFlight(info.run, tasksOf(state));
  refuseInFlight(running, stop);
  const recorded = tasksOf(state).flatMap(([, task]) => task.dispatches.map((d) => d.id));
  const dispatches = new Set([...recorded, ...running.map(({ dispatch }) => dispatch)]);
  // Everything that can refuse runs before the first change.
  if (remove) {
    checkRemovable(checkouts, project.worktreeLinks);
  }
  if (merge) {
    const others = openRuns().filter((other) => other !== feature);
    if (others.length > 0) {
      throw new Refusal(`close --merge: Run not closed: ${others.join(', ')}; finish it with team close <feature> first`);
    }
  }
  stopWorkers(dir, running);
  // A worker may have written to the worktree until it was stopped.
  if (remove && running.length > 0) {
    checkRemovable(checkouts, project.worktreeLinks);
  }
  if (merge) {
    await mergeInto(checkouts, project, join(dir, 'logs', 'close-verify.log'));
  }
  for (const dispatch of dispatches) {
    const receipt = object(orcaCall(['orchestration', 'worker-release', '--dispatch', dispatch]));
    say(`release ${dispatch}: ${text(receipt.status) || text(receipt.state) || 'ok'}`);
  }
  if (tryBoard(info.selector, 'completed')) {
    say('board: completed');
  }
  if (remove) {
    removeWorktree(checkouts, deleteBranch);
  }
  const closed = { at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), merged: merge, worktreeRemoved: remove };
  updateState(dir, (latest) => ({ ...latest, closed }));
}

export async function runClose(this: Context, flags: CloseFlags) {
  const { feature, dir, project } = openRun(this.feature);
  const held = deliveryLock(dir);
  try {
    await closeRun(feature, dir, project, flags);
  } finally {
    held.close();
  }
}
