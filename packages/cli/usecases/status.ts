// `team status`: a query. Queries read a Snapshot and return a view; they record nothing.
import { type Item, nextSteps } from '../domain/next.ts';
import type { Snapshot } from '../domain/snapshot.ts';

export type StatusView = {
  readonly feature: string;
  readonly runId: string;
  readonly stage: string;
  readonly gates: Readonly<Record<string, string>>;
  readonly tasks: readonly { id: string; title: string; status: string }[];
  readonly next: readonly Item[];
};

export const status = ({ state, tasks, config, delivery }: Snapshot): StatusView => ({
  feature: state.feature,
  runId: state.runId,
  stage: state.stage,
  gates: state.gates,
  tasks: tasks.map(({ id, title, status: taskStatus }) => ({ id, title, status: taskStatus })),
  next: nextSteps(state, config.maxAgents, delivery),
});
