// `team whoami`: help and refusals. The implementation is whoami.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, parseRefusal } from './help.ts';

export const whoami = buildCommand<Record<string, never>, [], Context>({
  loader: async () => (await import('./whoami.impl.ts')).runWhoami,
  parameters: { flags: flags({}) },
  docs: {
    brief: "this session's Orca identity",
    fullDescription: help(
      'Terminal handle, Orca session, agent, kind and repo of this session as JSON, as team init records it; null where unknown.',
      [parseRefusal],
      'team whoami',
    ),
  },
});
