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
export const toplevel = () => git('rev-parse', '--show-toplevel');
