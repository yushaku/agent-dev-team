// After the PO accepted: optional merge into the base branch, release of the workers, board, optional worktree removal.
import { join } from 'node:path';
import { runVerify } from '../checks/verify.ts';
import { object, text } from '../config/json.ts';
import type { Project } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { branchOf, dirtyOf, gitIn, isAncestor } from '../state/repo.ts';
import { runInfo, tasksOf } from '../state/run.ts';
import { readState, real, updateState } from '../state/store.ts';
import { hideLinks } from '../workspace/links.ts';
import { tryBoard } from './board.impl.ts';
import type { CloseFlags } from './close.spec.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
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
      throw new Refusal(
        `${merged.stdout}${merged.stderr}team: close --merge: conflict merging ${branch} into ${base}; merge aborted, nothing closed`,
      );
    }
    say(`merge: ${gitIn(main, 'log', '-1', '--format=%h %s').stdout.trim()}`);
  }
  if (!(await runVerify(project, main, log))) {
    throw new Refusal(
      `close --merge: verify failed on ${base} after the merge commit; nothing closed. Fix forward, or undo with git -C ${main} reset --hard ORIG_HEAD (PO call).`,
    );
  }
}

export async function runClose(this: Context, flags: CloseFlags) {
  const { merge = false, 'remove-worktree': remove = false, 'delete-branch': deleteBranch = false } = flags;
  if (deleteBranch && !remove) {
    throw new Refusal('close: --delete-branch needs --remove-worktree');
  }
  const { dir, project } = open(this.feature);
  const state = readState(dir);
  const info = runInfo(state);
  const checkouts = { ...info, base: text(object(state.workspace).base) || project.base };
  const dispatches = new Set(tasksOf(state).flatMap(([, task]) => task.dispatches.map((d) => d.id)));
  // Everything that can refuse runs before the first change.
  if (remove) {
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
    orcaCall(['worktree', 'rm', '--worktree', `path:${info.path}`, ...(deleteBranch ? ['--delete-branch'] : [])]);
    say(`removed ${info.path}${deleteBranch ? ' and its branch' : ''}`);
  }
  const closed = { at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), merged: merge, worktreeRemoved: remove };
  updateState(dir, (latest) => ({ ...latest, closed }));
}
