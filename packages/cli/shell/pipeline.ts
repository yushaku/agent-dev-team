// Every command runs this one path:
// resolve context → load snapshot → policies → decide → apply effects → record events → hooks → merge passed tickets
// → `after` effects → print the next list.
// The store is locked only while the events are appended: Orca may take long to start a worker, and other `team` calls go on.
import { checkRoles } from '../domain/config.ts';
import type { NewEvent, TeamEvent } from '../domain/events.ts';
import { inboxFeature, type InboxItem, inboxItems } from '../domain/inbox.ts';
import { itemLines, nextSteps, startRun } from '../domain/next.ts';
import { type Decision, type Effect, isGitKey, type Made, type Warning } from '../domain/plan.ts';
import { evaluate } from '../domain/policy.ts';
import { nameFeature } from '../domain/fix.ts';
import { endedWorkers, reconcile } from '../domain/reconcile.ts';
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
import { complain, inputFacts, observe, refused } from './observe.ts';

export type RunOptions = {
  readonly feature?: string;
  /** Policy id → why the caller overrides it. */
  readonly overrides?: ReadonlyMap<string, string>;
};

type Loaded = { context: Context; snapshot: Snapshot; orcaView: OrcaView; store: EventStore };
/** A fix as printed: it names the feature when the same command without `--feature` would pick another Run, or none. */
type FixFor = (fix: string) => string;
type Place = Awaited<ReturnType<typeof resolvePlace>>;

async function viewOf(orca: Orca, runId: string): Promise<OrcaView> {
  if (runId === '-') {
    return { tasks: [], workers: [], questions: [], prompts: [] };
  }
  const [tasks, workers, questions] = await Promise.all([orca.tasks(runId), orca.workers(runId), orca.questions(runId)]);
  // Read while any worker runs: worker-list does not always flag a worker that waits for permission.
  const prompts = workers.some(({ state }) => !endedWorkers.has(state)) ? await orca.prompts(runId) : [];
  return { tasks, workers, questions, prompts };
}

async function withSnapshot<T>(
  deps: Deps,
  { feature, readsChanges = false }: { feature?: string; readsChanges?: boolean },
  work: (loaded: Loaded & { fixFor: FixFor }) => Promise<T>,
): Promise<T> {
  const place = await resolvePlace(deps);
  deps.telemetry.set({ 'team.project': place.mainCheckout });
  const store = deps.openStore(place.storePath);
  try {
    const context = { ...place, feature: resolveFeature(deps, store, place.branch, feature) };
    deps.telemetry.set({ 'team.feature': context.feature });
    // Before Orca is asked: a command that fails there is still found by its Run.
    setRun(deps, store.read(context.feature));
    const fixFor: FixFor = bareFeature(deps, store, place.branch) === context.feature ? (fix) => fix : (fix) => nameFeature(fix, context.feature);
    return await work({ ...(await load(deps, context, store, readsChanges)), fixFor });
  } finally {
    store.close();
  }
}

function bareFeature(deps: Deps, store: EventStore, branch: string): string | undefined {
  try {
    return resolveFeature(deps, store, branch, undefined);
  } catch {
    return undefined;
  }
}

function setRun(deps: Deps, events: readonly TeamEvent[]): void {
  const started = events.find(({ type }) => type === 'run.started');
  if (started) {
    deps.telemetry.set({ 'team.run_id': started.runId });
  }
}

async function load(deps: Deps, context: Context, store: EventStore, readsChanges: boolean): Promise<Loaded> {
  const config = deps.config.load(context.mainCheckout);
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
export async function runQueryAll<View>(deps: Deps, query: (snapshot: Snapshot) => View): Promise<readonly FeatureView<View>[]> {
  const place: Place = await resolvePlace(deps);
  deps.telemetry.set({ 'team.project': place.mainCheckout });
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
}

export function runQuery<View>(deps: Deps, query: (snapshot: Snapshot) => View, options: RunOptions): Promise<View> {
  return withSnapshot(deps, { feature: options.feature }, ({ snapshot }) => Promise.resolve(query(snapshot)));
}

/** The events of one feature, or of every one with a Run. They are all a caller needs: Orca is not asked. */
export async function readEvents(deps: Deps, { feature, all }: { feature?: string; all?: boolean }): Promise<readonly TeamEvent[] | number> {
  const place: Place = await resolvePlace(deps);
  deps.telemetry.set({ 'team.project': place.mainCheckout });
  const store = deps.openStore(place.storePath);
  try {
    if (all) {
      return store.runs().flatMap((run) => store.read(run.feature));
    }
    const named = resolveFeature(deps, store, place.branch, feature);
    deps.telemetry.set({ 'team.feature': named });
    const events = store.read(named);
    setRun(deps, events);
    return events.length > 0 ? events : refused(deps, `feature "${named}" has no Run`, startRun(named));
  } finally {
    store.close();
  }
}

/** The team repo's inbox, whatever worktree the caller is in. */
function itemsOf(deps: Deps, store: EventStore): InboxItem[] {
  const runs = store.runs();
  const features = new Set([inboxFeature, ...runs.map(({ feature }) => feature)]);
  const events = [...features].flatMap((feature) => store.read(feature)).toSorted((a, b) => a.seq - b.seq);
  return inboxItems(events, new Set(runs.filter(({ closed }) => closed).map(({ feature }) => feature)), deps.teamHome);
}

export function readInbox(deps: Deps): Promise<readonly InboxItem[]> {
  return withInboxStore(deps, (store) => itemsOf(deps, store));
}

/** A write that belongs to no Run, so no policy and no next list. Exit code: 0 done, 1 refused. */
export async function runInbox(deps: Deps, decide: (items: readonly InboxItem[]) => Decision): Promise<number> {
  const config = inboxConfig(deps);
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
}

/** Exit code: 0 done, 1 refused. */
export async function runCommand<Input>(deps: Deps, useCase: UseCase<Input>, input: Input, options: RunOptions): Promise<number> {
  const overrides = options.overrides ?? new Map<string, string>();
  deps.telemetry.set(inputFacts(input));
  const outcome = await withSnapshot(
    deps,
    { feature: options.feature, readsChanges: useCase.readsChanges },
    async ({ context, snapshot, orcaView, store, fixFor }) => {
      if (!useCase.startsRun && snapshot.state.runId === '-') {
        return refused(deps, `feature "${context.feature}" has no Run`, startRun(context.feature));
      }
      if (snapshot.state.closed && !useCase.takesClosedRun) {
        return refused(deps, `feature "${context.feature}" is closed: its Run takes no more writes`, startRun('<new-feature>'));
      }
      const verdict = evaluate(useCase.policies, snapshot, input, new Set(overrides.keys()));
      if (verdict.denied) {
        const { message, fix, policy } = verdict.denied;
        return refused(deps, message, `${fixFor(fix)}, or --override ${policy} --because "<why>"`, policy);
      }
      const decision = useCase.decide(snapshot, input);
      if (decision.kind === 'refusal') {
        return refused(deps, decision.message, fixFor(decision.fix));
      }
      const warnings = verdict.warnings.map((warning) => ({ ...warning, fix: fixFor(warning.fix) }));
      const made = await applyEffects(deps, context, snapshot.state.runId, decision.effects ?? []);
      const toRecord = traced(deps, [
        ...decision.record(made),
        ...verdict.overridden.map((policy) => overrideEvent(context, snapshot.state.runId, useCase.name, policy, overrides.get(policy) ?? '')),
      ]);
      assertShape(toRecord);
      const appended = store.append(toRecord, useCase.takesClosedRun ? undefined : context.feature);
      if (appended.closed) {
        return closedMeanwhile(deps, context.feature, decision.effects ?? [], made);
      }
      observe(deps, { ...appended, warnings });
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
        warnings,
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
    complain(deps, { message: `${(error as Error).message.replaceAll(/\s+/g, ' ')}; rerun the same team ${useCase.name}` });
    return 1;
  }
  const { next } = outcome.decision;
  deps.io.out(next === undefined ? outcome.items : `next: ${next}\n`);
  return 0;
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
    return { merged, items: itemLines(nextSteps(after, config, delivery)) };
  } catch (error) {
    const why = (error as Error).message.replaceAll(/\s+/g, ' ');
    complain(deps, { message: `recorded, but Git could not be read after it: ${why}`, fix: 'team next' });
    return { merged, items: 'next: team next\n' };
  }
}

const overrideEvent = (context: Context, runId: string, command: string, policy: string, because: string): NewEvent => ({
  type: 'policy.overridden',
  v: 1,
  feature: context.feature,
  runId,
  actor: 'orchestrator',
  data: { policy, because, command },
});

/** Another command closed the Run while this one's effects ran: what they made in Orca is named, to be stopped. */
function closedMeanwhile(deps: Deps, feature: string, effects: readonly Effect[], made: Made): number {
  const idsOf = (kind: Effect['kind']): string[] => effects.flatMap((effect) => (effect.kind === kind && 'key' in effect ? [made.get(effect.key) ?? ''] : []));
  const workers = [...idsOf('orca.startWorker'), ...idsOf('orca.followUp')];
  const names = [...idsOf('orca.createTask').map((id) => `Task ${id}`), ...workers.map((id) => `worker ${id}`)];
  return refused(
    deps,
    `feature "${feature}" was closed while this command ran: nothing is recorded${names.length > 0 ? `, but it made ${names.join(', ')}` : ''}`,
    workers.length > 0 ? workers.map((id) => `orca orchestration worker-stop --dispatch ${id}`).join(' && ') : startRun('<new-feature>'),
  );
}

type Done = Appended & { readonly made: Made; readonly warnings: readonly Warning[]; readonly decision: Extract<Decision, { kind: 'plan' }> };

function printRecorded(deps: Deps, { warnings, recorded, existing, made, decision }: Done): void {
  deps.telemetry.set({
    ...(warnings.length > 0 && { 'team.policy_ids': warnings.map(({ policy }) => policy), 'team.warning': warnings.map(({ message }) => message) }),
  });
  for (const warning of warnings) {
    complain(deps, { ...warning, severity: 'warn' });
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
    const message = `another call did this step first; what this one made is not recorded: ${stray.join(', ')}`;
    complain(deps, { message, fix: 'stop it in Orca', severity: 'warn' });
  }
  for (const note of existing.length > 0 ? [] : (decision.notes ?? [])) {
    deps.io.out(`${note}\n`);
  }
}
