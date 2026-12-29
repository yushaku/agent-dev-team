// `team retro add`: one finding of a Run's retro, as an event. It changes nothing of the Run, so a closed one takes it too.
import { plan, refuse } from '../domain/plan.ts';
import type { UseCase } from '../domain/use-case.ts';

export type RetroAddInput = {
  readonly scope: string;
  readonly key: string;
  readonly problem: string;
  readonly evidence: string;
  readonly proposal: string;
};

const scopes = new Set(['team', 'project']);
const slug = /^[a-z0-9][a-z0-9-]*$/;

export const retroAdd: UseCase<RetroAddInput> = {
  name: 'retro add',
  policies: [],
  decide: ({ state }, { scope, key, problem, evidence, proposal }) => {
    if (!scopes.has(scope)) {
      return refuse(`no scope "${scope}"`, '--scope team or --scope project');
    }
    if (!slug.test(key)) {
      return refuse(`key "${key}" is not a slug`, 'lowercase letters, digits and dashes: --key slow-gate');
    }
    const empty = Object.entries({ problem, evidence, proposal }).find(([, text]) => !text.trim());
    if (empty) {
      return refuse(`--${empty[0]} is empty`, `--${empty[0]} "<text>"`);
    }
    const data = { scope, key, problem, evidence, proposal };
    return plan([
      {
        type: 'retro.finding',
        v: 1,
        feature: state.feature,
        runId: state.runId,
        actor: 'orchestrator',
        // The same finding again is a rerun; another wording of the same key is one more occurrence.
        idemKey: `retro:${state.feature}:${JSON.stringify(data)}`,
        data,
      },
    ]);
  },
};
