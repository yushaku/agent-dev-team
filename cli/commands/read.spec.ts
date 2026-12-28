// `team read`: flags, help and refusals. The implementation is read.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, positional, stateRefusals } from './help.ts';

export type ReadFlags = { readonly last?: string };

export const read = buildCommand<ReadFlags, [string], Context>({
  loader: async () => (await import('./read.impl.ts')).runRead,
  parameters: {
    flags: flags({ last: optional('N', 'number of messages (default: 5)') }),
    positional: positional('task-id|role', 'Task id, or a role for its last dispatched Task'),
  },
  docs: {
    brief: 'last transcript messages of a worker',
    fullDescription: help(
      "The last messages with text of the Task's latest Dispatch.\nUsage: team read [feature] <task-id|role> [--last N]",
      ['no <task-id|role>, or one without a Dispatch in run.json', 'a --last that is not a positive number', ...stateRefusals],
      'team read csv builder --last 3',
    ),
  },
});
