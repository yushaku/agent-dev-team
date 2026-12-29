// Every command runs this one path:
// resolve context → load snapshot → policies → decide → apply effects → record events → merge passed tickets → hooks
// → `after` effects → print the next list.
// The store is locked only while the events are appended: Orca may take long to start a worker, and other `team` calls go on.
import { checkRoles } from '../domain/config.ts';
import type { NewEvent } from '../domain/events.ts';
import { itemLines, nextSteps, startRun } from '../domain/next.ts';
import { type Decision, isGitKey, type Made, type Warning } from '../domain/plan.ts';
import { evaluate } from '../domain/policy.ts';
import { reconcile } from '../domain/reconcile.ts';
import { shapeErrors } from '../domain/event-data.ts';
import type { OrcaView, Snapshot } from '../domain/snapshot.ts';
import { fold } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';
import type { Appended, EventStore } from '../ports/event-store.ts';
import type { Orca } from '../ports/orca.ts';
import { type Context, resolveFeature, resolvePlace } from './context.ts';
import { deliveryOf } from './delivery.ts';
import type { Deps } from './deps.ts';
import { applyAfter, applyEffects, notify } from './executor.ts';
import { integrateDue } from './integrate.ts';

export type RunOptions = {
  readonly feature?: string;
  /** Policy id → why the caller overrides it. */
  readonly overrides?: ReadonlyMap<string, string>;
};

type Loaded = { context: Context; snapshot: Snapshot; orcaView: OrcaView; store: EventStore };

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
    const config = await deps.config.load(context.mainCheckout);
    const roles = checkRoles(config);
    const orcaView = await viewOf(deps.orca, fold(context.feature, store.read(context.feature), roles).runId);
    // Read after Orca answered: `team submit` records before its Task ends there, so no reported Task looks lost.
    const events = store.read(context.feature);
    const state = reconcile(fold(context.feature, events, roles), events, orcaView);
    const delivery = await deliveryOf(deps.git, context, events, readsChanges);
    const { worktree, mainCheckout, branch } = context;
    const { teamBin, skillsDir } = deps;
    return await work({
      context,
      snapshot: { state, events, tasks: orcaView.tasks, delivery, worktree, mainCheckout, branch, config, teamBin, skillsDir },
      orcaView,
      store,
    });
  } finally {
    store.close();
  }
}

export function runQuery<View>(deps: Deps, name: string, query: (snapshot: Snapshot) => View, options: RunOptions): Promise<View> {
  return deps.telemetry.span(`team.${name}`, {}, () => withSnapshot(deps, { feature: options.feature }, ({ snapshot }) => Promise.resolve(query(snapshot))));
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
        const verdict = evaluate(useCase.policies, snapshot, input, new Set(overrides.keys()));
        if (verdict.denied) {
          return refused(deps, verdict.denied.message, `${verdict.denied.fix}, or --override ${verdict.denied.policy} --because "<why>"`);
        }
        const decision = useCase.decide(snapshot, input);
        if (decision.kind === 'refusal') {
          return refused(deps, decision.message, decision.fix);
        }
        const made = await applyEffects(deps, context, snapshot.state.runId, decision.effects ?? []);
        const traceId = deps.telemetry.traceId();
        const toRecord = [
          ...decision.record(made),
          ...verdict.overridden.map((policy) => overrideEvent(context, snapshot.state.runId, useCase.name, policy, overrides.get(policy) ?? '')),
        ].map((event) => (traceId ? { ...event, traceId } : event));
        // A malformed event is a bug in the use case, not the caller's mistake: fail before anything is recorded.
        const malformed = toRecord.flatMap((event) => shapeErrors(event).map((error) => `${event.type} ${error}`));
        if (malformed.length > 0) {
          throw new Error(`event shape: ${malformed.join(', ')}`);
        }
        const appended = store.append(toRecord);
        const { checkRoles: roles } = snapshot.state;
        const merged = await integrateDue(deps, { context, store, checkRoles: roles, orcaView });
        const events = store.read(context.feature);
        const after = reconcile(fold(context.feature, events, roles), events, orcaView);
        const delivery = await deliveryOf(deps.git, context, events, false);
        const recorded = [...appended.recorded, ...merged];
        return { ...appended, recorded, context, snapshot, after, delivery, made, warnings: verdict.warnings, decision };
      },
    );
    if (typeof outcome === 'number') {
      return outcome;
    }
    await notify(deps, outcome.context, outcome.snapshot.config, outcome.recorded);
    printRecorded(deps, outcome);
    // After the hooks: a rerun repeats these, never the hooks. Also when the step was recorded before: that is what a rerun is for.
    try {
      await applyAfter(deps, outcome.decision.after ?? []);
    } catch (error) {
      deps.io.err(`team: ${(error as Error).message.replaceAll(/\s+/g, ' ')}; rerun the same team ${useCase.name}\n`);
      return 1;
    }
    const { next } = outcome.decision;
    deps.io.out(next === undefined ? itemLines(nextSteps(outcome.after, outcome.snapshot.config.maxAgents, outcome.delivery)) : `next: ${next}\n`);
    return 0;
  });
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
