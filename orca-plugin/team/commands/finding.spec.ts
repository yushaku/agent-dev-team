// `team finding`: flags, help and refusals. The implementation is finding.impl.ts.
import { buildCommand, buildRouteMap } from '@stricli/core';
import type { Context } from './context.ts';
import { flags, help, optional, positional, stateRefusals, value } from './help.ts';

export type AddFlags = { readonly task: string; readonly axis: string; readonly severity: string; readonly location: string };
export type AnswerFlags = { readonly commit?: string; readonly reject?: string };
export type VerifyFlags = { readonly evidence: string };
export type ListFlags = { readonly task?: string; readonly status?: string };

const addRefusals = [
  'add: no --task, --axis standards|spec, --severity must|should, --location <file:line> or text; a --task that is not a review or re-review Task, or is already submitted',
];
const answerRefusals = [
  'answer: an unknown ID, a finding that is not open, not exactly one of --commit and --reject, empty evidence, a commit not in the branch',
];
const verifyRefusals = ['verify: an unknown ID, a finding that is not answered, no resolved|open, empty --evidence'];
const listRefusals = ['list: an unknown --status, a --task that is not a review or re-review Task'];
const addExample = 'team finding add --task task_1 --axis spec --severity must --location src/a.ts:12 "export drops the header"';

const add = buildCommand<AddFlags, [string], Context>({
  loader: async () => (await import('./finding.impl.ts')).addFinding,
  parameters: {
    flags: flags({
      task: value('ID', 'the review or re-review Task that found it'),
      axis: value('AXIS', 'standards (IDs S<n>) or spec (IDs P<n>)'),
      severity: value('LEVEL', 'must or should'),
      location: value('FILE:LINE', 'where it is'),
    }),
    positional: positional('text', 'impact and evidence'),
  },
  docs: {
    brief: 'record a finding and print its ID',
    fullDescription: help('Record a finding and print its ID.', [...addRefusals, ...stateRefusals], addExample),
  },
});

const answer = buildCommand<AnswerFlags, [string], Context>({
  loader: async () => (await import('./finding.impl.ts')).answerFinding,
  parameters: {
    flags: flags({ commit: optional('SHA', 'the commit that fixes it'), reject: optional('TEXT', 'evidence that it is wrong') }),
    positional: positional('ID', 'S<n> or P<n>'),
  },
  docs: {
    brief: 'answer an open finding with a commit or a rejection',
    fullDescription: help(
      'Answer an open finding with a fix commit or a rejection with evidence.',
      [...answerRefusals, ...stateRefusals],
      'team finding answer P1 --commit 1a2b3c4',
    ),
  },
});

const verify = buildCommand<VerifyFlags, [string, string], Context>({
  loader: async () => (await import('./finding.impl.ts')).verifyFinding,
  parameters: {
    flags: flags({ evidence: value('TEXT', 'what you checked') }),
    positional: {
      kind: 'tuple',
      parameters: [
        { parse: String, placeholder: 'ID', brief: 'S<n> or P<n>' },
        { parse: String, placeholder: 'resolved|open', brief: 'whether the answer settles it' },
      ],
    },
  },
  docs: {
    brief: 'mark an answered finding resolved or open',
    fullDescription: help(
      'Mark an answered finding resolved, or open again.',
      [...verifyRefusals, ...stateRefusals],
      'team finding verify P1 resolved --evidence "test passes"',
    ),
  },
});

const list = buildCommand<ListFlags, [], Context>({
  loader: async () => (await import('./finding.impl.ts')).listFindings,
  parameters: { flags: flags({ task: optional('ID', 'findings of one review or re-review Task'), status: optional('STATUS', 'open, answered or resolved') }) },
  docs: {
    brief: 'ID, status, severity, Task, location and text of each finding',
    fullDescription: help(
      'Print ID, status, severity, Task, location and text of each finding, tab separated.',
      [...listRefusals, ...stateRefusals],
      'team finding list --status open',
    ),
  },
});

export const findingActions = { add, answer, verify, list };

export const finding = buildRouteMap({
  routes: findingActions,
  docs: {
    brief: 'review findings as records: add, answer, verify, list',
    fullDescription: help(
      'Review findings as records: add, answer, verify, list.\nUsage: team finding [feature] <add|answer|verify|list> ...',
      [...addRefusals, ...answerRefusals, ...verifyRefusals, ...listRefusals, 'no action or an unknown action', ...stateRefusals],
      addExample,
    ),
  },
});
