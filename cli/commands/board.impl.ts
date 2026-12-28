import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { runInfo } from '../state/run.ts';
import { readState } from '../state/store.ts';
import { boardMissing } from './board.rules.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { note, say } from './output.ts';

const set = (selector: string, status: string) => orcaCall(['worktree', 'set', '--worktree', selector, '--workspace-status', status]);

/** For a step that stands without the board; returns whether it was set. */
export function tryBoard(selector: string, status: string) {
  try {
    set(selector, status);
    return true;
  } catch {
    note('team: could not set board status (non-fatal)');
    return false;
  }
}

export function runBoard(this: Context, _flags: Record<string, never>, status: string) {
  const { dir } = open(this.feature);
  if (!status) {
    throw new Refusal(`board: ${boardMissing.status}`);
  }
  set(runInfo(readState(dir)).selector, status);
  say(`board: ${status}`);
}
