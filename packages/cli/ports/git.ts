export interface Git {
  /** The shared `.git` directory of every worktree of the repository. */
  commonDir(cwd: string): Promise<string>;
  /** The top of the worktree `cwd` is in. */
  worktree(cwd: string): Promise<string>;
  branch(cwd: string): Promise<string>;
  /** The full id of the commit `ref` names, undefined when the repository has none. */
  commit(cwd: string, ref: string): Promise<string | undefined>;
  /** Creates the branch from `base`, or reuses it when it exists. */
  ensureBranch(cwd: string, branch: string, base: string): Promise<void>;
  /** The local branch's commit, and the worktree that has it checked out. Undefined when there is no such branch. */
  findBranch(cwd: string, branch: string): Promise<{ readonly head: string; readonly checkedOutAt?: string } | undefined>;
  /** Also true for the same commit. */
  isAncestor(cwd: string, ancestor: string, commit: string): Promise<boolean>;
  /** Moves the ref alone, no checkout; fails when the branch is not at `from`. */
  moveBranch(cwd: string, branch: string, from: string, to: string): Promise<void>;
  /** What is not committed in the worktree, one `git status --porcelain` line each; ignored files are left out. */
  changes(worktree: string): Promise<string[]>;
}
