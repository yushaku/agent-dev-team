import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { Refusal } from '../config/refusal.ts';

function git(...args: string[]) {
  const r = spawnSync('git', args, { encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Refusal('not inside a git repo');
  }
  return r.stdout.trimEnd();
}

export const mainCheckout = () => dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir'));
/** The commit `name` stands for in `cwd`, or '' when it is none. */
export function commitOf(cwd: string, name: string) {
  const r = spawnSync('git', ['-C', cwd, 'rev-parse', '-q', '--verify', `${name}^{commit}`], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : '';
}

/** The short branch name, 'HEAD' when detached. Not `--abbrev-ref`: a same-named tag turns that into `heads/<name>`. */
export const branchOf = (cwd: string) => git('-C', cwd, 'rev-parse', '--symbolic-full-name', 'HEAD').replace(/^refs\/heads\//, '');
export const toplevel = () => git('rev-parse', '--show-toplevel');

/** The full sha of `rev` when it is a commit on `branch`, else ''. */
export function commitIn(cwd: string, rev: string, branch: string) {
  const sha = commitOf(cwd, rev);
  return sha && spawnSync('git', ['-C', cwd, 'merge-base', '--is-ancestor', sha, `refs/heads/${branch}`]).status === 0 ? sha : '';
}
