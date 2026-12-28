// `team status`: flags, help and refusals. The implementation is status.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, stateRefusals, toggle, runRefusal } from './help.ts';

export type StatusFlags = { readonly json?: boolean };

export const status = buildCommand<StatusFlags, [], Context>({
  loader: async () => (await import('./status.impl.ts')).runStatus,
  parameters: { flags: flags({ json: toggle('print feature, run, stage, next, tasks and warnings as JSON') }) },
  docs: {
    brief: 'Tasks, Dispatches, reports and verdicts',
    fullDescription: help(
      [
        'Prints the stage (planning, building, in review, fix round N, Gate 2 pending or resolved, closed; qc or qc done for a',
        'solo Run) and the next team command ("-" when none is certain), both from run.json, then',
        'the Orca Tasks of the Run with their latest Dispatch, report path and stored verdict ("missing": finished',
        'without one). Warns about a completed or failed build, fix or review no round command processed (a new build records a passed review).',
        'Usage: team status [feature] [--json]',
      ].join('\n'),
      ['a task list Orca refuses', runRefusal, ...stateRefusals],
      'team status csv',
    ),
  },
});
