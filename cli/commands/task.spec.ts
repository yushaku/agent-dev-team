// `team task`: flags, help and refusals. The implementation is task.impl.ts.
import { buildCommand } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, positional, stateRefusals, runRefusal } from './help.ts';

export type TaskFlags = { readonly title?: string; readonly deps?: string };

export const taskFlags = {
  title: optional('TEXT', "Task title (default: the ticket name or the Goal's first clause, with the kind for a follow-up)"),
  deps: optional('ID,ID', 'Tasks this one waits for'),
};

export const taskRefusals = [
  'a spec that is not a file or was not written by team spec',
  "a Reviewer whose tier is not above every Builder's",
  'a first review whose last Builder Task of the same work is a fix (team rereview, or --kind re-review)',
  'no --title when the ticket file name gives none, a task-create Orca refuses',
];

export const task = buildCommand<TaskFlags, [string], Context>({
  loader: async () => (await import('./task.impl.ts')).runTask,
  parameters: { flags: flags(taskFlags), positional: positional('spec', 'path printed by team spec, or its file name in specs/') },
  docs: {
    brief: 'create the Orca Task',
    fullDescription: help(
      'Create the Orca Task from what team spec generated (edits to the file are dropped) and record the Task facts in run.json. Prints the Task id.\nUsage: team task [feature] <spec> [flags]',
      [...taskRefusals, runRefusal, ...stateRefusals],
      'team task csv .team/csv/specs/01-builder.md',
    ),
  },
});
