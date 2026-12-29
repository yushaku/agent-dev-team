// `team submit`: flags, help and refusals. The implementation is submit.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, positional, stateRefusals, toggle } from './help.ts';

export type SubmitFlags = {
  readonly summary?: string;
  readonly check?: boolean;
  readonly from?: string;
  readonly verdict?: string;
  readonly partial?: string;
  readonly blocked?: string;
  readonly failed?: string;
  readonly inconclusive?: string;
};

const refusals = [
  'no report path, a report that does not exist or is not the Task of its Role in run.json, unfilled FILL lines, an empty Evidence (QC: or Findings)',
  'a report that is not the Output file of its Task (an archived one), or of a Dispatch that was replaced',
  'a ## Result that starts with a verdict word; a flag of another role; two verdict flags; a flag without a reason; --verdict missing or outside the list of the role',
  'QC --verdict blocked on a Task already completed by an earlier verdict',
  'Builder implemented: uncommitted changes, no green team verify at HEAD, an open Must fix; Reviewer pass: no green team verify at HEAD',
  'no --from and no Orca session here; --summary or a reason starting with FILL:',
];

export const submit = buildCommand<SubmitFlags, [string], Context>({
  loader: async () => (await import('./submit.impl.ts')).submitReport,
  parameters: {
    flags: flags({
      summary: optional('TEXT', 'the worker_done body (default: ## Result)'),
      check: toggle('check only: stores nothing, leaves the report a draft'),
      from: optional('ID', 'orca_session_id:... of the worker (default: this session)'),
      verdict: optional('WORD', 'QC: ship, fix first, needs human, blocked; Support Engineer: confirmed, not reproduced, needs clarification, blocked'),
      partial: optional('REASON', 'Builder: partial'),
      blocked: optional('REASON', 'Builder and Reviewer: blocked'),
      failed: optional('REASON', 'Builder: failed'),
      inconclusive: optional('REASON', 'Reviewer: inconclusive'),
    }),
    positional: positional('report', 'the Output path of the Task spec'),
  },
  docs: {
    brief: 'check a worker report, store its verdict and send worker_done',
    fullDescription: help(
      'Check the prefilled report, store the verdict on its Task, write it into the report and send worker_done\n' +
        '(outcome failed for blocked and failed). Builder: implemented unless --partial|--blocked|--failed.\n' +
        'Reviewer: Standards and Spec come from the team finding records; changes requested while a Must fix is\n' +
        'open or not verified, else pass. QC completes its Task unless blocked; that also closes a Run team solo\n' +
        'created, once all its Tasks are completed QC Tasks.',
      [...refusals, ...stateRefusals],
      'team submit .team/csv/reports/01-builder.md --partial "export of empty files left"',
    ),
  },
});
