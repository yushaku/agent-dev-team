// `team retro add`: one finding of a Run's retro, as an event. It changes nothing of the Run, so a closed one takes it too.
import { inboxFeature } from '../domain/inbox.ts';
import { type AfterEffect, plan, refuse } from '../domain/plan.ts';
import { isSlug } from '../domain/slug.ts';
import type { UseCase } from '../domain/use-case.ts';

export type RetroAddInput = {
  readonly scope: string;
  readonly key: string;
  readonly problem: string;
  readonly evidence: string;
  readonly proposal: string;
};

const scopes = new Set(['team', 'project']);

export const retroAdd: UseCase<RetroAddInput> = {
  name: 'retro add',
  takesClosedRun: true,
  policies: [],
  decide: ({ state, mainCheckout, teamHome }, { scope, key, problem, evidence, proposal }) => {
    if (!scopes.has(scope)) {
      return refuse(`no scope "${scope}"`, '--scope team or --scope project');
    }
    if (!isSlug(key)) {
      return refuse(`key "${key}" is not a slug`, 'lowercase letters, digits and dashes: --key slow-gate');
    }
    const empty = Object.entries({ problem, evidence, proposal }).find(([, text]) => !text.trim());
    if (empty) {
      return refuse(`--${empty[0]} is empty`, `--${empty[0]} "<text>"`);
    }
    const data = { scope, key, problem, evidence, proposal };
    // In the team repo itself the finding below is what its inbox reads.
    const after: AfterEffect[] = [];
    if (scope === 'team' && mainCheckout !== teamHome) {
      const feedback = { key, problem, evidence, proposal, source: { project: mainCheckout, feature: state.feature, run_id: state.runId } };
      const event = { type: 'feedback.received', v: 1, feature: inboxFeature, runId: '-', actor: 'orchestrator', data: feedback } as const;
      after.push({ kind: 'inbox.receive', event: { ...event, idemKey: `feedback:${JSON.stringify(feedback)}` } });
    }
    const events = [
      {
        type: 'retro.finding',
        v: 1,
        feature: state.feature,
        runId: state.runId,
        actor: 'orchestrator',
        // The same finding again is a rerun; another wording of the same key is one more occurrence.
        idemKey: `retro:${state.feature}:${JSON.stringify(data)}`,
        data,
      } as const,
    ];
    return plan(events, { after });
  },
};
