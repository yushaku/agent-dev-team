export interface Git {
  /** The shared `.git` directory of every worktree of the repository. */
  commonDir(cwd: string): Promise<string>;
  /** The top of the worktree `cwd` is in. */
  worktree(cwd: string): Promise<string>;
  branch(cwd: string): Promise<string>;
  /** The full id of the commit `ref` names, undefined when the repository has none. */
  commit(cwd: string, ref: string): Promise<string | undefined>;
  /** Creates the branch, or reuses it when it exists. A `base` branch is fetched from origin first; the start is whichever of the two is ahead. */
  ensureBranch(cwd: string, branch: string, base: string): Promise<void>;
  /** The local branch's commit, and the worktree that has it checked out. Undefined when there is no such branch. */
  findBranch(cwd: string, branch: string): Promise<{ readonly head: string; readonly checkedOutAt?: string } | undefined>;
  /** Also true for the same commit. */
  isAncestor(cwd: string, ancestor: string, commit: string): Promise<boolean>;
  /** The best common ancestor, undefined when there is none. */
  mergeBase(cwd: string, one: string, other: string): Promise<string | undefined>;
  /** The tree of `theirs` merged into `ours`, without a checkout; undefined when they conflict. */
  mergeTree(cwd: string, ours: string, theirs: string): Promise<string | undefined>;
  /** A commit of `tree` on `parents`; no ref moves. */
  commitTree(cwd: string, tree: string, parents: readonly string[], message: string): Promise<string>;
  /** Moves the ref alone, no checkout; fails when the branch is not at `from`. */
  moveBranch(cwd: string, branch: string, from: string, to: string): Promise<void>;
  /** Moves the worktree's branch and files forward to `commit`; fails unless that is a fast-forward. */
  fastForward(worktree: string, commit: string): Promise<void>;
  /** What is not committed in the worktree, one `git status --porcelain` line each; ignored files are left out. */
  changes(worktree: string): Promise<string[]>;
}
