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

export const branchOf = (cwd: string) => git('-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD');
export const toplevel = () => git('rev-parse', '--show-toplevel');
