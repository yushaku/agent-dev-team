// `team verify`: flags, help and refusals. The implementation is checks.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, stateRefusals, toggle } from './help.ts';

export type CheckFlags = { readonly reuse?: boolean };

export const verify = buildCommand<CheckFlags, [], Context>({
  loader: async () => (await import('./checks.impl.ts')).runVerify,
  parameters: { flags: flags({ reuse: toggle('keep a green log at the same clean HEAD and the same commands.verify') }) },
  docs: {
    brief: 'run commands.verify and log it',
    fullDescription: help(
      [
        'Run commands.verify in the feature workspace, logged as logs/verify-<sha>.log with the result per command;',
        'exit 1 when one fails. commands.serial: true waits for other verifies, commands.parallel: true runs the',
        'commands at the same time. With uncommitted changes the log is named -dirty and does not count for submit.',
        'Usage: team verify [feature] [--reuse]',
      ].join('\n'),
      stateRefusals,
      'team verify csv --reuse',
    ),
  },
});
