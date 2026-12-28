// `team spec`: flags, help and refusals. The implementation is spec.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, positional, repeatable, stateRefusals } from './help.ts';

export type SpecFlags = {
  readonly catalog?: string;
  readonly tier?: string;
  readonly selection?: string;
  readonly ticket?: string;
  readonly goal?: string;
  readonly scope?: string;
  readonly kind?: string;
  readonly round?: string;
  readonly cause?: string;
  readonly reuse?: string;
  readonly target?: string;
  readonly name?: string;
  readonly constraint?: readonly string[];
  readonly skill?: readonly string[];
  readonly ref?: readonly string[];
};

export const specFlags = {
  catalog: optional('ALIAS', 'models.catalog entry; its tier comes from models.tiers'),
  tier: optional('TIER', "fast|work|top; must contain the catalog entry (needed when several do and the role's tier is not one)"),
  selection: optional('TEXT', 'why this tier and entry (Selection:)'),
  ticket: optional('PATH', 'ticket file; replaces --goal and --scope'),
  goal: optional('TEXT', 'observable result, for Tasks without a ticket'),
  scope: optional('TEXT', 'entry points and editable paths, for Tasks without a ticket'),
  kind: optional('KIND', 'build|review|fix|re-review|delivery|close|merge|other (default by role)'),
  round: optional('N', 'round number; required for fix and re-review'),
  cause: optional('CAUSE', 'defect|requirements|scope|standards'),
  reuse: optional('ROLE', "continue on that role's last worker: copy its Routing"),
  target: optional('REV', 'commit a review reads (Review-Target:)'),
  name: optional('SUFFIX', 'file name suffix'),
  constraint: repeatable('TEXT', 'added to Constraints'),
  skill: repeatable('PATH', 'added to Skills'),
  ref: repeatable('TEXT', 'added to Refs'),
};

export const specRefusals = [
  'a flag value that starts with FILL: (an unfilled template line)',
  'no --selection, neither --catalog nor --reuse, or no --goal and --scope without --ticket (the flags are named)',
  'an unknown role (builder, reviewer, support-engineer)',
  'a bad --kind or --cause, a fix or re-review without a positive --round, a --name that is not a file name part',
  '--ticket with --goal or --scope, a --ticket that is not a file, a --target that is no commit',
  'a --catalog alias not in models.catalog, disabled, without agent, in no tier or in several without --tier and none is models.roles.<role>.tier, or not in --tier',
  '--reuse of a role with no dispatched Task, or with another --tier',
  "a Reviewer catalog whose tier is not above every Builder's (top is enough when a Builder is top)",
];

export const spec = buildCommand<SpecFlags, [string], Context>({
  loader: async () => (await import('./spec.impl.ts')).runSpec,
  parameters: { flags: flags(specFlags), positional: positional('role', 'builder, reviewer or support-engineer') },
  docs: {
    brief: 'write a Task spec',
    fullDescription: help(
      [
        'Write specs/NN-<role>[-rN|-NAME].md, record its facts in run.json and print its path.',
        'Usage: team spec [feature] <role> [flags]',
        'Selection, Goal and Scope come from the flags only. The file is output: it is never read back.',
        'Constraints already carry worker communication, browser, matt.*, human_only and the gortex rule.',
      ].join('\n'),
      [...specRefusals, ...stateRefusals],
      'team spec csv builder --catalog claude-work --ticket .team/csv/issues/01-export.md --selection "bounded port"',
    ),
  },
});
