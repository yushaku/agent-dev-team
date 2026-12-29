// `team next`: a query. Every item the Orchestrator can act on now; `--all` asks it of every open Run.
import { type Item, nextSteps } from '../domain/next.ts';
import type { Snapshot } from '../domain/snapshot.ts';

export const next = ({ state, config, delivery }: Snapshot): readonly Item[] => nextSteps(state, config.maxAgents, delivery);

/** The same items, each command naming the feature. */
export const nextNamed = ({ state, config, delivery }: Snapshot): readonly Item[] => nextSteps(state, config.maxAgents, delivery, state.feature);
