// `team retry`: flags, help and refusals. The implementation is retry.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { dispatchRefusals } from './dispatch.spec.ts';
import { flags, help, optional, positional, stateRefusals, toggle, runRefusal } from './help.ts';

export type RetryFlags = { readonly reason?: string; readonly catalog?: string; readonly fresh?: boolean };

export const retry = buildCommand<RetryFlags, [string], Context>({
  loader: async () => (await import('./retry.impl.ts')).runRetry,
  parameters: {
    flags: flags({
      reason: optional('TEXT', 'the error the worker hit; required without --fresh'),
      fresh: toggle('the worker did not fail: start the Task over in a new session, for example a fix round on a new Builder'),
      catalog: optional('ALIAS', "another entry of the Task's tier (default: the entry of the stopped Dispatch)"),
    }),
    positional: positional('task-id|role', 'Task id, or a role for its last dispatched Task'),
  },
  docs: {
    brief: 'stop a worker and dispatch its Task to a new one',
    fullDescription: help(
      [
        'Stop the latest Dispatch of the Task, set the Task ready and dispatch it to a new worker session, never to a',
        'kept terminal; adds a Retry line with the reason to handoff.md.',
        'Usage: team retry [feature] <task-id|role> --reason TEXT | --fresh [--catalog ALIAS]',
      ].join('\n'),
      [
        'neither --reason nor --fresh, a value starting with FILL:',
        'no <task-id|role>, or one without a Dispatch in run.json',
        'a completed Task (a new round is team fix, rereview or start)',
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals,
      ],
      'team retry csv builder --reason "insufficient balance" --catalog codex-work',
    ),
  },
});
