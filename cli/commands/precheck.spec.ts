// `team precheck`: flags, help and refusals. The implementation is checks.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, stateRefusals } from './help.ts';

export type PrecheckFlags = { readonly base?: string };

export const precheck = buildCommand<PrecheckFlags, [], Context>({
  loader: async () => (await import('./checks.impl.ts')).runPrecheck,
  parameters: {
    flags: flags({ base: optional('REF', 'check base...HEAD (default: the last passed revision in the branch, else the base branch)') }),
  },
  docs: {
    brief: 'mechanical review checks',
    fullDescription: help(
      [
        'Mechanical review checks of base...HEAD, logged as logs/precheck-<sha>-<inputs>.log and reused for the same',
        'inputs. "must:" lines (empty range, conflict markers, AGENTS.md/CLAUDE.md changed, secrets) exit 1; "look:"',
        'lines need judgment (deleted tests, fewer assertions, skip or lint-off markers, check config, commits to',
        "squash, large files, conflicts with the base branch). Lists the criteria of the last Builder Task's ticket.",
        'Usage: team precheck [feature] [--base REF]',
      ].join('\n'),
      ['a --base that is no commit', ...stateRefusals],
      'team precheck csv --base main',
    ),
  },
});
