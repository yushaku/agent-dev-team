// `team init <feature> --objective <text>`: the feature's branch and its Orca Run. Running it again changes nothing.
import { plan, refuse } from '../domain/plan.ts';
import { isSlug } from '../domain/slug.ts';
import type { UseCase } from '../domain/use-case.ts';

export type InitInput = {
  readonly feature: string;
  readonly objective: string;
  readonly branch?: string;
  readonly base?: string;
};

export const init: UseCase<InitInput> = {
  name: 'init',
  policies: [],
  startsRun: true,
  decide: ({ state, worktree, config }, input) => {
    if (!isSlug(input.feature)) {
      return refuse(`feature "${input.feature}" is not a slug`, 'lowercase letters, digits and dashes: team init csv-export --objective "<text>"');
    }
    if (state.runId !== '-') {
      return plan([]);
    }
    const branch = input.branch ?? `feat/${input.feature}`;
    const base = input.base ?? config.base;
    return plan(
      (made) => [
        {
          type: 'run.started',
          v: 1,
          feature: input.feature,
          runId: made.get('run') ?? '-',
          actor: 'orchestrator',
          idemKey: `run:${input.feature}`,
          data: { objective: input.objective, branch, worktree, base },
        },
      ],
      {
        effects: [
          { kind: 'git.ensureBranch', key: `branch:${branch}`, branch, base },
          { kind: 'orca.createRun', key: 'run', objective: input.objective },
        ],
      },
    );
  },
};
