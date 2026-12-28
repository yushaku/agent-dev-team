// Who may review: a tier above every Builder (top when a Builder runs top), in a session of its own.
import { tierRank } from '../config/catalog.ts';
import { Refusal } from '../config/refusal.ts';
import { factsOf, type Task } from './run.ts';

/** A terminal runs what the Dispatch that started its worker asked for. A Task attached later says nothing. */
const terminalTier = (tasks: [string, Task][], terminal: string) =>
  tasks.flatMap(([, task]) => task.dispatches).find((d) => d.terminal === terminal && d.tier !== undefined)?.tier;

export function checkReviewTier(tasks: [string, Task][], role: string, tier: string) {
  if (role !== 'reviewer' || !tier) {
    return;
  }
  // Its own Routing, and what really ran: a reused terminal keeps the tier it was started on.
  const builders = tasks
    .filter(([, t]) => t.role === 'builder')
    .flatMap(([id, t]) => [factsOf(t, `tasks.${id}`)?.routing?.tier, ...t.dispatches.map((d) => (d.terminal ? terminalTier(tasks, d.terminal) : d.tier))])
    .map((ran) => tierRank(ran ?? ''));
  const rank = tierRank(tier);
  if (rank <= Math.max(0, ...builders) && rank !== tierRank('top')) {
    throw new Refusal(`Reviewer tier ${tier} is not above the Builder's; pick a catalog entry of a higher tier (top when the Builder runs top)`);
  }
}

/** The terminal a Reviewer is sent to: not a Builder's, and started on a tier that may review. */
export function checkReviewTerminal(tasks: [string, Task][], role: string, terminal: string) {
  if (role !== 'reviewer' || !terminal) {
    return;
  }
  if (tasks.some(([, t]) => t.role === 'builder' && t.dispatches.some((d) => d.terminal === terminal))) {
    throw new Refusal(`Reviewer terminal ${terminal} is a Builder's session; the Reviewer needs its own session`);
  }
  const tier = terminalTier(tasks, terminal);
  if (!tier) {
    throw new Refusal(`Reviewer terminal ${terminal}: its tier is not in run.json; start a new worker instead`);
  }
  checkReviewTier(tasks, role, tier);
}
