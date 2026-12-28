// `team status`: flags, help and refusals. The implementation is status.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, stateRefusals, toggle } from './help.ts';

export type StatusFlags = { readonly json?: boolean };

export const status = buildCommand<StatusFlags, [], Context>({
  loader: async () => (await import('./status.impl.ts')).runStatus,
  parameters: { flags: flags({ json: toggle('print feature, run, tasks and warnings as JSON') }) },
  docs: {
    brief: 'Tasks, Dispatches, reports and verdicts',
    fullDescription: help(
      [
        'The Orca Tasks of the Run with their latest Dispatch, report path and stored verdict ("missing": finished',
        'without one). Warns about a finished build, fix or review no round command processed, and a handoff.md over',
        '40 lines.',
        'Usage: team status [feature] [--json]',
      ].join('\n'),
      ['a task list Orca refuses', ...stateRefusals],
      'team status csv',
    ),
  },
});
