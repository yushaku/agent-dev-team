// `team dispatch`: flags, help and refusals. The implementation is dispatch.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, positional, stateRefusals, runRefusal } from './help.ts';

export type DispatchFlags = { readonly terminal?: string; readonly reuse?: string; readonly catalog?: string };

export const terminalFlag = optional('HANDLE', 'start on a kept terminal instead of a new worker');

export const dispatchRefusals = [
  '--terminal with --reuse, or --catalog with either; --reuse of a role with no worker terminal',
  'a Task or spec not recorded in run.json, a Task without Routing (not created by team task)',
  "a --catalog entry outside the Task's tier",
  "a Reviewer whose tier is not above every Builder's, in a Builder's terminal, or on a kept terminal whose tier is not (or is unknown)",
  'a worker-start Orca refuses (routing.jsonl and run.json are left as they were)',
  'a local write failing after the worker started (the Dispatch id is named; do not dispatch again)',
];

export const dispatch = buildCommand<DispatchFlags, [string], Context>({
  loader: async () => (await import('./dispatch.impl.ts')).runDispatch,
  parameters: {
    flags: flags({
      terminal: terminalFlag,
      reuse: optional('ROLE', "the terminal of that role's last worker"),
      catalog: optional('ALIAS', "retry on another entry of the Task's tier (stop the failed Dispatch first)"),
    }),
    positional: positional('task-id|spec', 'Task id, or its spec: a path or a file name in specs/'),
  },
  docs: {
    brief: 'start the worker',
    fullDescription: help(
      'Start a worker (--keep-open) on the feature workspace or a kept terminal, append routing.jsonl, record\nthe Dispatch and prefill the report.\nUsage: team dispatch [feature] <task-id|spec> [flags]',
      [...dispatchRefusals, runRefusal, ...stateRefusals],
      'team dispatch csv task_1234',
    ),
  },
});
