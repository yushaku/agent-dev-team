// `team gate`: flags, help and refusals. The implementation is gate.impl.ts, loaded only when a command runs.
import { buildCommand, buildRouteMap } from '@stricli/core';
import type { Context } from './context.ts';
import { gateNameRule } from './gate.rules.ts';
import { flags, help, optional, positional, stateRefusals, value, runRefusal } from './help.ts';

export type OpenFlags = { readonly material: string; readonly question?: string; readonly task?: string; readonly options?: string };
export type ResolveFlags = { readonly answer: string };

const openRefusals = [
  `open: no NAME (${gateNameRule}), no --material, a --task not in run.json, or an open gate of the same NAME, gate2 on a closed Run, a close still running after 60s`,
];
const resolveRefusals = [
  `resolve: no NAME or id (${gateNameRule}), no --answer, or no open gate of that NAME or id, or another --answer than the one recorded when retrying`,
];
const openExample = 'team gate open gate1 --material .team/csv/spec.md';

const open = buildCommand<OpenFlags, [string], Context>({
  loader: async () => (await import('./gate.impl.ts')).openGate,
  parameters: {
    flags: flags({
      material: value('PATH', 'the document the PO decides on'),
      question: optional('TEXT', 'the question (default: "PO decision for <NAME>")'),
      task: optional('ID', 'Task of the gate (default: the latest Task, else a planning Task team creates)'),
      options: optional('JSON', 'answer options, passed to Orca'),
    }),
    positional: positional('NAME', 'gate1, gate2, g-ui, g-pr, g-reply, g-scope or any label'),
  },
  docs: {
    brief: 'create the gate on a Task, material path in its question',
    fullDescription: help('Create the gate on a Task, material path in its question.', [...openRefusals, runRefusal, ...stateRefusals], openExample),
  },
});

const resolve = buildCommand<ResolveFlags, [string], Context>({
  loader: async () => (await import('./gate.impl.ts')).resolveGate,
  parameters: {
    flags: flags({ answer: value('TEXT', "the PO's answer") }),
    positional: positional('NAME|gate-id', 'name or id of the gate'),
  },
  docs: {
    brief: "pass the PO's answer and close the latest open gate of that name",
    fullDescription: help(
      "Pass the PO's answer and close the latest open gate of that name.",
      [...resolveRefusals, runRefusal, ...stateRefusals],
      'team gate resolve gate1 --answer approved',
    ),
  },
});

const list = buildCommand<Record<string, never>, [], Context>({
  loader: async () => (await import('./gate.impl.ts')).listGates,
  parameters: { flags: flags({}) },
  docs: {
    brief: 'status, name, gate id, Task and material of every gate',
    fullDescription: help('Print status, name, gate id, Task and material of every gate.', stateRefusals, 'team gate list'),
  },
});

export const gateActions = { open, resolve, list };

export const gate = buildRouteMap({
  routes: gateActions,
  docs: {
    brief: 'PO gates as Orca decision gates: open, resolve, list (accept opens gate2 itself)',
    fullDescription: help(
      'PO gates as Orca decision gates: open, resolve, list (accept opens gate2 itself).\nUsage: team gate [feature] <open|resolve|list> ...',
      [...openRefusals, ...resolveRefusals, 'no action or an unknown action', runRefusal, ...stateRefusals],
      openExample,
    ),
  },
});
