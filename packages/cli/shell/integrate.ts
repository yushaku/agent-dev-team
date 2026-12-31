// After a command records: merges every ticket that is now due, so a pass never waits for the Orchestrator. A conflict or a
// branch that cannot move records nothing; `team next` lists it. A failure is reported and never undoes the command.
import { teamOf } from '../domain/command.ts';
import type { TeamEvent } from '../domain/events.ts';
import type { ProjectConfig } from '../domain/config.ts';
import { dueTickets, integration } from '../domain/integrate.ts';
import { reconcile } from '../domain/reconcile.ts';
import type { OrcaView } from '../domain/snapshot.ts';
import { fold } from '../domain/state.ts';
import type { EventStore } from '../ports/event-store.ts';
import type { Context } from './context.ts';
import { deliveryOf } from './delivery.ts';
import type { Deps } from './deps.ts';
import { applyEffects, notify, traced } from './executor.ts';
import { complain } from './observe.ts';

type Run = {
  readonly context: Context;
  readonly store: EventStore;
  readonly config: ProjectConfig;
  readonly checkRoles: readonly string[];
  readonly orcaView: OrcaView;
};

/** Another merge may move the feature branch between the read and the move. */
const attempts = 3;

async function mergeOne(deps: Deps, run: Run, no: string, left: number): Promise<readonly TeamEvent[]> {
  const { context, store, checkRoles, orcaView } = run;
  const events = store.read(context.feature);
  const state = reconcile(fold(context.feature, events, checkRoles), events, orcaView);
  const delivery = await deliveryOf(deps.git, context, events, state, false);
  if (!delivery || !dueTickets(state).some((ticket) => ticket.no === no)) {
    return [];
  }
  const step = integration(state, delivery, no);
  if ('on' in step) {
    return [];
  }
  try {
    const made = await applyEffects(deps, context, state.runId, step.effects);
    return store.append(traced(deps, [step.record(made)])).recorded;
  } catch (error) {
    if (left > 1) {
      return mergeOne(deps, run, no, left - 1);
    }
    const why = (error as Error).message.replaceAll(/\s+/g, ' ');
    complain(deps, { message: `ticket ${no} is not merged: ${why}`, fix: teamOf(context.feature)(`integrate --ticket ${no}`) });
    return [];
  }
}

/** Returns the events it recorded, their hooks run: a later ticket's failure must not lose an earlier one's. */
export async function integrateDue(deps: Deps, run: Run): Promise<readonly TeamEvent[]> {
  const { context, store, config, checkRoles } = run;
  const due = dueTickets(fold(context.feature, store.read(context.feature), checkRoles));
  return due.reduce<Promise<readonly TeamEvent[]>>(async (done, { no }) => {
    const before = await done;
    const merged = await mergeOne(deps, run, no, attempts);
    await notify(deps, context, config, merged);
    return [...before, ...merged];
  }, Promise.resolve([]));
}
