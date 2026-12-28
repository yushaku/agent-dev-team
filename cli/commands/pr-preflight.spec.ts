// `team pr-preflight`: flags, help and refusals. The implementation is checks.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, positional, stateRefusals } from './help.ts';

export type PreflightFlags = { readonly remote?: string };

export const prPreflight = buildCommand<PreflightFlags, [string], Context>({
  loader: async () => (await import('./checks.impl.ts')).runPreflight,
  parameters: {
    flags: flags({ remote: optional('NAME', 'remote of the target branch (default: origin)') }),
    positional: positional('target', 'branch the PR goes to'),
  },
  docs: {
    brief: 'checks before a PR from a long-lived branch',
    fullDescription: help(
      [
        'Fetch, then list the outgoing commits by author, the commits of other authors that are on no remote branch',
        'and not in target (ask the PO), and the wip commits with their live lines.',
        'Usage: team pr-preflight [feature] <target> [--remote NAME]',
      ].join('\n'),
      ['no <target>, a fetch that fails, a target the remote does not have', ...stateRefusals],
      'team pr-preflight csv main',
    ),
  },
});
