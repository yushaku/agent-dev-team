// `team next`: a query. Every item the Orchestrator can act on now.
import { type Item, nextSteps } from '../domain/next.ts';
import type { Snapshot } from '../domain/snapshot.ts';

export const next = ({ state, config, delivery }: Snapshot): readonly Item[] => nextSteps(state, config.maxAgents, delivery);
