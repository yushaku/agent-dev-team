// `team accept`: flags, help and refusals. The implementation is accept.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, stateRefusals, runRefusal } from './help.ts';

export type AcceptFlags = { readonly material?: string; readonly unreviewed?: string };

export const accept = buildCommand<AcceptFlags, [], Context>({
  loader: async () => (await import('./accept.impl.ts')).runAccept,
  parameters: {
    flags: flags({
      material: optional('PATH', 'the document the PO decides on (default: the review report)'),
      unreviewed: optional('REASON', 'why changes since the review target need no review, for example a merge of the base branch'),
    }),
  },
  docs: {
    brief: 'after a pass review, open Gate 2',
    fullDescription: help(
      [
        'After a review submitted as pass: verify (as team verify --reuse), open the gate2 Orca gate on the review',
        'Task, record the review as processed in run.json and set the board to in-review.',
        'Usage: team accept [feature] [--material PATH] [--unreviewed REASON]',
      ].join('\n'),
      [
        'no dispatched review Task, a Builder Task after it, or a review whose stored verdict is not pass',
        'uncommitted changes in the workspace',
        'without --unreviewed: files changed since the review target, or a review without a usable target',
        'an open gate2 of another Task or with other material than --material',
        'a verify that fails, or that leaves uncommitted changes or another HEAD; a gate Orca refuses (nothing is recorded)',
        'a value starting with FILL:',
        runRefusal,
        ...stateRefusals,
      ],
      'team accept csv --material .team/csv/reports/delivery.md',
    ),
  },
});
