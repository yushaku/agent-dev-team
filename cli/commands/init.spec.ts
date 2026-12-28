// `team init`: flags, help and refusals. The implementation is init.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, parseRefusal, positional, toggle, value, runRefusal } from './help.ts';

export type InitFlags = { readonly objective: string; readonly branch?: string; readonly base?: string; readonly here?: boolean };

export const init = buildCommand<InitFlags, [string], Context>({
  loader: async () => (await import('./init.impl.ts')).runInit,
  parameters: {
    flags: flags({
      objective: value('TEXT', 'what the Run delivers'),
      branch: optional('BRANCH', 'feature branch (default: feat/<feature>)'),
      base: optional('REF', 'base branch (default: branches.base, else main)'),
      here: toggle('use the current checkout instead of a new worktree'),
    }),
    positional: positional('feature', 'feature name'),
  },
  docs: {
    brief: 'worktree, .team, Orca Run',
    fullDescription: help(
      [
        'Worktree (or current checkout with --here), .team and worktree_links links, feature directories,',
        'Orca Run, run.json, handoff.md skeleton, board in-progress. A rerun reuses run.json.',
      ].join('\n'),
      [
        'no <feature> or one starting with "-", no --objective, not inside a git repo',
        'a worktree or run-create receipt without a path or Run id, a config.yaml outside the YAML subset',
        runRefusal,
        parseRefusal,
      ],
      'team init csv --objective "CSV export"',
    ),
  },
});
