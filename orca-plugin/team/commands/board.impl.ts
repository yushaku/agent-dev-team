import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { runInfo } from '../state/run.ts';
import { readState } from '../state/store.ts';
import { boardMissing } from './board.rules.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { say } from './output.ts';

export function runBoard(this: Context, _flags: Record<string, never>, status: string) {
  const { dir } = open(this.feature);
  if (!status) {
    throw new Refusal(`board: ${boardMissing.status}`);
  }
  orcaCall(['worktree', 'set', '--worktree', runInfo(readState(dir)).selector, '--workspace-status', status]);
  say(`board: ${status}`);
}
