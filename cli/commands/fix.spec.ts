// `team fix`: flags, help and refusals. The implementation is rounds.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { dispatchRefusals } from './dispatch.spec.ts';
import { flags, help, stateRefusals, runRefusal } from './help.ts';
import { type RoundFlags, roundFlags } from './review.spec.ts';
import { specFlags } from './spec.spec.ts';

export type FixFlags = RoundFlags & { readonly cause?: string; readonly round?: string };

const { cause, round } = specFlags;

export const fix = buildCommand<FixFlags, [], Context>({
  loader: async () => (await import('./rounds.impl.ts')).runFix,
  parameters: { flags: flags({ cause, round, ...roundFlags }) },
  docs: {
    brief: 'fix round on the same Builder',
    fullDescription: help(
      [
        'After a review submitted as changes requested: fix round N (review round + 1) on the same Builder and work,',
        'listing the open findings; records the review as processed in run.json.',
        'Usage: team fix [feature] [flags]',
      ].join('\n'),
      [
        'no review Task, or a Builder Task already follows the last one',
        'a review whose stored verdict is not changes requested',
        'a --round that is not the next one; round 3 or later without --round N (after the PO approves it)',
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals,
      ],
      'team fix csv',
    ),
  },
});
