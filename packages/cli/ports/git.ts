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
}
