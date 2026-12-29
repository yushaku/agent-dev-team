// `team solo`: flags, help and refusals. The implementation is solo.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, parseRefusal, positional, value, runRefusal } from './help.ts';

export type SoloFlags = { readonly role: string; readonly goal: string; readonly scope?: string; readonly base?: string };

export const solo = buildCommand<SoloFlags, [string], Context>({
  loader: async () => (await import('./solo.impl.ts')).runSolo,
  parameters: {
    flags: flags({
      role: value('ROLE', 'qc'),
      goal: value('TEXT', 'what the session works on'),
      scope: optional('TEXT', 'limits of the work (default: set by the session within the Goal)'),
      base: optional('REF', 'base branch of a new Run (default: branches.base, else main)'),
    }),
    positional: positional('feature', 'feature name'),
  },
  docs: {
    brief: 'PO-invoked session with its own Task',
    fullDescription: help(
      [
        'For a session the PO started: init on the current checkout and branch, spec, Orca Task, Dispatch to this',
        "terminal and prefilled report. A rerun resumes the role's open Task and keeps its report. team submit finishes it,",
        'and with a final verdict closes a Run that solo created (solo opens it again).',
        'Usage: team solo <feature> --role qc --goal TEXT [--scope TEXT] [--base REF]',
      ].join('\n'),
      [
        'no <feature> or one starting with "-", a --role other than qc, no --goal, a value starting with FILL:',
        'not inside a git repo, a config.yaml outside the YAML subset, a malformed run.json',
        'a task-create Orca refuses (its spec is removed), a receipt without an id',
        runRefusal,
        parseRefusal,
      ],
      'team solo login --role qc --goal "QC fix/login"',
    ),
  },
});
