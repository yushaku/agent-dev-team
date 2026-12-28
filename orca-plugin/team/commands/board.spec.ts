// `team board`: help and refusals. The implementation is board.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, positional, stateRefusals } from './help.ts';

export const board = buildCommand<Record<string, never>, [string], Context>({
  loader: async () => (await import('./board.impl.ts')).runBoard,
  parameters: { flags: flags({}), positional: positional('status', 'todo, in-progress, in-review or completed') },
  docs: {
    brief: 'set the workspace status',
    fullDescription: help(
      'Set the board status of the feature workspace.\nUsage: team board [feature] <todo|in-progress|in-review|completed>',
      ['no <status>, a status Orca refuses', ...stateRefusals],
      'team board csv in-review',
    ),
  },
});
