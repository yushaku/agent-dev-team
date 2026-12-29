// `team close`: flags, help and refusals. The implementation is close.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, stateRefusals, toggle, runRefusal } from './help.ts';

export type CloseFlags = {
  readonly merge?: boolean;
  readonly 'remove-worktree'?: boolean;
  readonly 'delete-branch'?: boolean;
  readonly 'stop-workers'?: boolean;
};

export const close = buildCommand<CloseFlags, [], Context>({
  loader: async () => (await import('./close.impl.ts')).runClose,
  parameters: {
    flags: flags({
      merge: toggle('first merge the feature branch into the base branch (--no-ff) in the main checkout and verify there'),
      'remove-worktree': toggle('remove the feature worktree'),
      'delete-branch': toggle('with --remove-worktree: delete its branch too (says when Orca or git kept it)'),
      'stop-workers': toggle('first stop the workers of Tasks still dispatched, and cancel those Tasks'),
    }),
  },
  docs: {
    brief: 'finish an accepted feature',
    fullDescription: help(
      [
        'After the PO accepts the delivery: optional merge (then bin/setup in the team repo), release every recorded worker, board completed, optional',
        'worktree removal; recorded as closed in run.json.',
        'Usage: team close [feature] [--merge] [--remove-worktree [--delete-branch]] [--stop-workers]',
      ].join('\n'),
      [
        'an open gate2 (team gate resolve gate2 --answer ... first)',
        'a worker Task still dispatched in Orca, without --stop-workers',
        '--delete-branch without --remove-worktree',
        '--remove-worktree or --merge when the workspace is the main checkout or has uncommitted changes; --remove-worktree from inside the worktree',
        '--merge while another Run of the repo is not closed (one team solo created closes at its final QC verdict)',
        '--merge when the main checkout is not on the base branch or has uncommitted changes',
        'a merge conflict (merge aborted), a verify or bin/setup that fails after the merge (merge kept); nothing is closed',
        runRefusal,
        ...stateRefusals,
      ],
      'team close csv --remove-worktree',
    ),
  },
});
