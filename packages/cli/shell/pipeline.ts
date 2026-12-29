// Every command runs this one path:
// resolve context → load snapshot → policies → decide → apply effects → record events → hooks → merge passed tickets
// → `after` effects → print the next list.
// The store is locked only while the events are appended: Orca may take long to start a worker, and other `team` calls go on.
import { checkRoles } from '../domain/config.ts';
import type { NewEvent, TeamEvent } from '../domain/events.ts';
import { inboxFeature, type InboxItem, inboxItems } from '../domain/inbox.ts';
import { itemLines, nextSteps, startRun } from '../domain/next.ts';
import { type Decision, isGitKey, type Made, type Warning } from '../domain/plan.ts';
import { evaluate } from '../domain/policy.ts';
import { reconcile } from '../domain/reconcile.ts';
import { assertShape } from '../domain/event-data.ts';
import type { OrcaView, Snapshot } from '../domain/snapshot.ts';
import { fold } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';
import type { Appended, EventStore } from '../ports/event-store.ts';
import type { Orca } from '../ports/orca.ts';
import { type Context, resolveFeature, resolvePlace } from './context.ts';
import { deliveryOf } from './delivery.ts';
import type { Deps } from './deps.ts';
import { applyAfter, applyEffects, notify, traced } from './executor.ts';
import { inboxConfig, withInboxStore } from './inbox-store.ts';
import { integrateDue } from './integrate.ts';

export type RunOptions = {
  readonly feature?: string;
  /** Policy id → why the caller overrides it. */
  readonly overrides?: ReadonlyMap<string, string>;
};

type Loaded = { context: Context; snapshot: Snapshot; orcaView: OrcaView; store: EventStore };
type Place = Awaited<ReturnType<typeof resolvePlace>>;

async function viewOf(orca: Orca, runId: string): Promise<OrcaView> {
  if (runId === '-') {
    return { tasks: [], workers: [], questions: [], prompts: [] };
  }
  const [tasks, workers, questions] = await Promise.all([orca.tasks(runId), orca.workers(runId), orca.questions(runId)]);
  // The mail is read only when a worker waits for permission.
  const prompts = workers.some(({ attention }) => attention.includes('approval')) ? await orca.prompts(runId) : [];
  return { tasks, workers, questions, prompts };
}

async function withSnapshot<T>(
  deps: Deps,
  { feature, readsChanges = false }: { feature?: string; readsChanges?: boolean },
  work: (loaded: Loaded) => Promise<T>,
): Promise<T> {
  const place = await resolvePlace(deps);
  const store = deps.openStore(place.storePath);
  try {
    const context = { ...place, feature: resolveFeature(deps, store, place.branch, feature) };
    return await work(await load(deps, context, store, readsChanges));
  } finally {
    store.close();
  }
}

async function load(deps: Deps, context: Context, store: EventStore, readsChanges: boolean): Promise<Loaded> {
  const config = await deps.config.load(context.mainCheckout);
  const roles = checkRoles(config);
  const orcaView = await viewOf(deps.orca, fold(context.feature, store.read(context.feature), roles).runId);
  // Read after Orca answered: `team submit` records before its Task ends there, so no reported Task looks lost.
  const events = store.read(context.feature);
  const state = reconcile(fold(context.feature, events, roles), events, orcaView);
  const delivery = await deliveryOf(deps.git, context, events, state, readsChanges);
  const { worktree, mainCheckout, branch } = context;
  const { teamBin, skillsDir, teamHome } = deps;
  const snapshot = { state, events, tasks: orcaView.tasks, delivery, worktree, mainCheckout, branch, config, teamBin, skillsDir, teamHome };
  return { context, snapshot, orcaView, store };
}

export type FeatureView<View> = { readonly feature: string; readonly runId: string } & ({ readonly view: View } | { readonly error: string });

/** The query on every open Run, oldest first. A Run that cannot be read is reported in its place, the others still answer. */
export function runQueryAll<View>(deps: Deps, name: string, query: (snapshot: Snapshot) => View): Promise<readonly FeatureView<View>[]> {
  return deps.telemetry.span(`team.${name}`, {}, async () => {
    const place: Place = await resolvePlace(deps);
    const store = deps.openStore(place.storePath);
    try {
      const open = store.runs().filter(({ closed }) => !closed);
      return await Promise.all(
        open.map(async ({ feature, runId }): Promise<FeatureView<View>> => {
          try {
            const { snapshot } = await load(deps, { ...place, feature }, store, false);
            return { feature, runId, view: query(snapshot) };
          } catch (error) {
            return { feature, runId, error: (error as Error).message.replaceAll(/\s+/g, ' ') };
          }
        }),
      );
    } finally {
      store.close();
    }
  });
}

export function runQuery<View>(deps: Deps, name: string, query: (snapshot: Snapshot) => View, options: RunOptions): Promise<View> {
  return deps.telemetry.span(`team.${name}`, {}, () => withSnapshot(deps, { feature: options.feature }, ({ snapshot }) => Promise.resolve(query(snapshot))));
}

/** The events of one feature, or of every one with a Run. They are all a caller needs: Orca is not asked. */
export function readEvents(deps: Deps, name: string, { feature, all }: { feature?: string; all?: boolean }): Promise<readonly TeamEvent[] | number> {
  return deps.telemetry.span(`team.${name}`, {}, async () => {
    const place: Place = await resolvePlace(deps);
    const store = deps.openStore(place.storePath);
    try {
      if (all) {
        return store.runs().flatMap((run) => store.read(run.feature));
      }
      const named = resolveFeature(deps, store, place.branch, feature);
      const events = store.read(named);
      return events.length > 0 ? events : refused(deps, `feature "${named}" has no Run`, startRun(named));
    } finally {
      store.close();
    }
  });
}

/** The team repo's inbox, whatever worktree the caller is in. */
function itemsOf(deps: Deps, store: EventStore): InboxItem[] {
  const runs = store.runs();
  const features = new Set([inboxFeature, ...runs.map(({ feature }) => feature)]);
  const events = [...features].flatMap((feature) => store.read(feature)).toSorted((a, b) => a.seq - b.seq);
  return inboxItems(events, new Set(runs.filter(({ closed }) => closed).map(({ feature }) => feature)), deps.teamHome);
}

export function readInbox(deps: Deps): Promise<readonly InboxItem[]> {
  return deps.telemetry.span('team.inbox', {}, () => withInboxStore(deps, (store) => itemsOf(deps, store)));
}

/** A write that belongs to no Run, so no policy and no next list. Exit code: 0 done, 1 refused. */
export function runInbox(deps: Deps, name: string, decide: (items: readonly InboxItem[]) => Decision): Promise<number> {
  return deps.telemetry.span(`team.${name}`, {}, async () => {
    const config = await inboxConfig(deps);
    const recorded = await withInboxStore(deps, (store) => {
      const decision = decide(itemsOf(deps, store));
      if (decision.kind === 'refusal') {
        return refused(deps, decision.message, decision.fix);
      }
      const events = traced(deps, decision.record(new Map()));
      assertShape(events);
      return store.append(events).recorded;
    });
    if (typeof recorded === 'number') {
      return recorded;
    }
    for (const event of recorded) {
      deps.io.out(`recorded ${event.type} #${String(event.seq)}\n`);
    }
    await notify(deps, { mainCheckout: deps.teamHome }, config, recorded);
    return 0;
  });
}

/** Exit code: 0 done, 1 refused. */
export function runCommand<Input>(deps: Deps, useCase: UseCase<Input>, input: Input, options: RunOptions): Promise<number> {
  const overrides = options.overrides ?? new Map<string, string>();
  return deps.telemetry.span(`team.${useCase.name}`, {}, async () => {
    const outcome = await withSnapshot(
      deps,
      { feature: options.feature, readsChanges: useCase.readsChanges },
      async ({ context, snapshot, orcaView, store }) => {
        if (!useCase.startsRun && snapshot.state.runId === '-') {
          return refused(deps, `feature "${context.feature}" has no Run`, startRun(context.feature));
        }
        if (snapshot.state.closed && !useCase.takesClosedRun) {
          return refused(deps, `feature "${context.feature}" is closed: its Run takes no more writes`, startRun('<new-feature>'));
        }
        const verdict = evaluate(useCase.policies, snapshot, input, new Set(overrides.keys()));
        if (verdict.denied) {
          return refused(deps, verdict.denied.message, `${verdict.denied.fix}, or --override ${verdict.denied.policy} --because "<why>"`);
        }
        const decision = useCase.decide(snapshot, input);
        if (decision.kind === 'refusal') {
          return refused(deps, decision.message, decision.fix);
        }
        const made = await applyEffects(deps, context, snapshot.state.runId, decision.effects ?? []);
        const toRecord = traced(deps, [
          ...decision.record(made),
          ...verdict.overridden.map((policy) => overrideEvent(context, snapshot.state.runId, useCase.name, policy, overrides.get(policy) ?? '')),
        ]);
        assertShape(toRecord);
        const appended = store.append(toRecord);
        // Before anything that reads Git: a rerun finds these recorded and runs no hook for them.
        await notify(deps, context, snapshot.config, appended.recorded);
        const delivered = await deliver(deps, { context, store, config: snapshot.config, checkRoles: snapshot.state.checkRoles, orcaView });
        return {
          ...appended,
          ...delivered,
          recorded: [...appended.recorded, ...delivered.merged],
          context,
          snapshot,
          made,
          warnings: verdict.warnings,
          decision,
        };
      },
    );
    if (typeof outcome === 'number') {
      return outcome;
    }
    printRecorded(deps, outcome);
    // After the hooks: a rerun repeats these, never the hooks. Also when the step was recorded before: that is what a rerun is for.
    try {
      await applyAfter(deps, outcome.decision.after ?? []);
    } catch (error) {
      deps.io.err(`team: ${(error as Error).message.replaceAll(/\s+/g, ' ')}; rerun the same team ${useCase.name}\n`);
      return 1;
    }
    const { next } = outcome.decision;
    deps.io.out(next === undefined ? outcome.items : `next: ${next}\n`);
    return 0;
  });
}

type Delivered = { readonly merged: readonly TeamEvent[]; readonly items: string };

/** Merges what is due and lists what is next. The command is recorded by now: a failure here is reported, never ends it. */
async function deliver(deps: Deps, run: Parameters<typeof integrateDue>[1]): Promise<Delivered> {
  const { context, store, config, checkRoles, orcaView } = run;
  let merged: readonly TeamEvent[] = [];
  try {
    merged = await integrateDue(deps, run);
    const events = store.read(context.feature);
    const after = reconcile(fold(context.feature, events, checkRoles), events, orcaView);
    const delivery = await deliveryOf(deps.git, context, events, after, false);
    return { merged, items: itemLines(nextSteps(after, config.maxAgents, delivery)) };
  } catch (error) {
    deps.io.err(`team: recorded, but Git could not be read after it: ${(error as Error).message.replaceAll(/\s+/g, ' ')}\n  fix: team next\n`);
    return { merged, items: 'next: team next\n' };
  }
}

export function refused(deps: Deps, message: string, fix: string): number {
  deps.io.err(`team: ${message}\n  fix: ${fix}\n`);
  return 1;
}

const overrideEvent = (context: Context, runId: string, command: string, policy: string, because: string): NewEvent => ({
  type: 'policy.overridden',
  v: 1,
  feature: context.feature,
  runId,
  actor: 'orchestrator',
  data: { policy, because, command },
});

type Done = Appended & { readonly made: Made; readonly warnings: readonly Warning[]; readonly decision: Extract<Decision, { kind: 'plan' }> };

function printRecorded(deps: Deps, { warnings, recorded, existing, made, decision }: Done): void {
  for (const warning of warnings) {
    deps.io.err(`team: warning [${warning.policy}] ${warning.message}\n  fix: ${warning.fix}\n`);
  }
  for (const event of recorded) {
    deps.io.out(`recorded ${event.type} #${String(event.seq)}\n`);
  }
  for (const event of existing) {
    deps.io.out(`already recorded: ${event.type} #${String(event.seq)}\n`);
  }
  if (recorded.length + existing.length === 0) {
    deps.io.out('no change: already recorded\n');
  }
  // Another call recorded the step while this one's effects ran.
  const stray = [...made].filter(([key]) => !isGitKey(key)).map(([, id]) => id);
  if (existing.length > 0 && stray.length > 0) {
    deps.io.err(`team: another call did this step first; what this one made is not recorded: ${stray.join(', ')}\n  fix: stop it in Orca\n`);
  }
  for (const note of existing.length > 0 ? [] : (decision.notes ?? [])) {
    deps.io.out(`${note}\n`);
  }
}
