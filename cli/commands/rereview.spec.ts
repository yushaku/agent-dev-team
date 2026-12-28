// `team rereview`: flags, help and refusals. The implementation is rounds.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { dispatchRefusals } from './dispatch.spec.ts';
import { flags, help, stateRefusals, runRefusal } from './help.ts';
import { type RoundFlags, roundFlags } from './review.spec.ts';

export const rereview = buildCommand<RoundFlags, [], Context>({
  loader: async () => (await import('./rounds.impl.ts')).runRereview,
  parameters: { flags: flags(roundFlags) },
  docs: {
    brief: 'scoped re-review on the same Reviewer',
    fullDescription: help(
      [
        'After a fix submitted as implemented: run precheck and send the same Reviewer the prior findings and the',
        'fix delta; records the fix as processed in run.json.',
        'Usage: team rereview [feature] [flags]',
      ].join('\n'),
      [
        'no dispatched Builder Task, the last one is no fix, or it already has its review',
        'a fix whose stored verdict is not implemented, or that answers no review',
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals,
      ],
      'team rereview csv',
    ),
  },
});
