// `team start`: flags, help and refusals. The implementation is start.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { dispatchRefusals, terminalFlag } from './dispatch.spec.ts';
import { flags, help, positional, stateRefusals, runRefusal } from './help.ts';
import { type SpecFlags, specFlags, specRefusals } from './spec.spec.ts';
import { type TaskFlags, taskFlags, taskRefusals } from './task.spec.ts';

export type StartFlags = SpecFlags & TaskFlags & { readonly terminal?: string };

export const start = buildCommand<StartFlags, [string], Context>({
  loader: async () => (await import('./start.impl.ts')).runStart,
  parameters: {
    flags: flags({ ...specFlags, ...taskFlags, terminal: terminalFlag }),
    positional: positional('spec|role', 'a role writes the spec first; a spec (a path or a file name in specs/) is used as it is'),
  },
  docs: {
    brief: 'spec + task + dispatch',
    fullDescription: help(
      'spec, task and dispatch in one step; a spec that start wrote is removed when the Task is refused.\nUsage: team start [feature] <spec|role> [spec, task and dispatch flags]',
      ['spec flags other than --reuse with an existing spec file', ...specRefusals, ...taskRefusals, ...dispatchRefusals, runRefusal, ...stateRefusals],
      'team start csv builder --catalog claude-work --ticket .team/csv/issues/01-export.md --selection "bounded port"',
    ),
  },
});
