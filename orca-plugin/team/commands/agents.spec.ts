// `team agents`: flags, help and refusals. The implementation is agents.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, parseRefusal, toggle } from './help.ts';

export type AgentsFlags = { readonly json?: boolean; readonly check?: boolean };

export const agents = buildCommand<AgentsFlags, [], Context>({
  loader: async () => (await import('./agents.impl.ts')).runAgents,
  parameters: {
    flags: flags({
      json: toggle('full lists and per-model effort levels'),
      check: toggle('validate .team/config.yaml models against this host; exit 1 on errors'),
    }),
  },
  docs: {
    brief: 'agents and models on this host',
    fullDescription: help(
      'Orca agents on this host: CLI, launch flags Orca passes, own default model, the models each lists\n(read-only local sources).',
      [
        '--json with --check',
        '--check outside a git repo, without .team/config.yaml, or with config errors',
        'orca agent installed failing, a config.yaml outside the YAML subset',
        parseRefusal,
      ],
      'team agents --check',
    ),
  },
});
