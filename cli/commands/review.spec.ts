// `team review`: flags, help and refusals. The implementation is rounds.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, stateRefusals, value, runRefusal } from './help.ts';
import { dispatchRefusals } from './dispatch.spec.ts';
import { specFlags } from './spec.spec.ts';

export type RoundFlags = {
  readonly selection?: string;
  readonly constraint?: readonly string[];
  readonly skill?: readonly string[];
  readonly ref?: readonly string[];
};
export type ReviewFlags = RoundFlags & { readonly catalog: string; readonly tier?: string; readonly base?: string };

const { selection, constraint, skill, ref, tier } = specFlags;
export const roundFlags = { selection, constraint, skill, ref };

export const review = buildCommand<ReviewFlags, [], Context>({
  loader: async () => (await import('./rounds.impl.ts')).runReview,
  parameters: {
    flags: flags({
      catalog: value('ALIAS', "models.catalog entry of a tier above the Builder's"),
      tier,
      base: optional('REF', 'review base...HEAD (default: the last passed revision in the branch, else the base branch)'),
      ...roundFlags,
    }),
  },
  docs: {
    brief: 'review a build on a new Reviewer',
    fullDescription: help(
      [
        'After a build submitted as implemented: run precheck and start a Reviewer on base...HEAD, with the ticket,',
        'the Builder report and the precheck log as Refs; records the build as processed in run.json.',
        'Usage: team review [feature] --catalog A [flags]',
      ].join('\n'),
      [
        'no dispatched Builder Task, or the last one is a fix (team rereview) or already has its review',
        'a build whose stored verdict is not implemented',
        'a --base that is no commit',
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals,
      ],
      'team review csv --catalog codex-top',
    ),
  },
});
