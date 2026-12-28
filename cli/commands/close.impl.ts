// After the PO accepted: optional merge into the base branch (then bin/setup, for the team repo), release of the workers, board, optional worktree removal.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { runVerify } from '../checks/verify.ts';
import { object, text } from '../config/json.ts';
import type { Project } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { branchOf, dirtyOf, gitIn, isAncestor } from '../state/repo.ts';
import { runInfo, tasksOf } from '../state/run.ts';
import { openRuns, readState, real, updateState } from '../state/store.ts';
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

export async function runClose(this: Context, flags: CloseFlags) {
  const { merge = false, 'remove-worktree': remove = false, 'delete-branch': deleteBranch = false } = flags;
  if (deleteBranch && !remove) {
    throw new Refusal('close: --delete-branch needs --remove-worktree');
  }
  const { feature, dir, project } = open(this.feature);
  const state = readState(dir);
  const info = runInfo(state);
  const checkouts = { ...info, base: text(object(state.workspace).base) || project.base };
  const dispatches = new Set(tasksOf(state).flatMap(([, task]) => task.dispatches.map((d) => d.id)));
  // Everything that can refuse runs before the first change.
  if (remove) {
    checkRemovable(checkouts, project.worktreeLinks);
  }
  if (merge) {
    const others = openRuns().filter((other) => other !== feature);
    if (others.length > 0) {
      throw new Refusal(`close --merge: Run not closed: ${others.join(', ')}; finish it with team close <feature> first`);
    }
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
