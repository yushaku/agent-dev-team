// Every command runs this one path:
// resolve context → load snapshot → policies → decide → apply effects → record events → hooks → print next.
import type { NewEvent, TeamEvent } from '../domain/events.ts';
import { nextStep } from '../domain/next.ts';
import type { Warning } from '../domain/plan.ts';
import { evaluate } from '../domain/policy.ts';
import { shapeErrors } from '../domain/event-data.ts';
import type { Snapshot } from '../domain/snapshot.ts';
import { fold } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';
import type { EventTx } from '../ports/event-store.ts';
import { type Context, resolveContext } from './context.ts';
import type { Deps } from './deps.ts';
import { applyEffects, notify } from './executor.ts';

export type RunOptions = {
  readonly feature?: string;
  /** Policy id → why the caller overrides it. */
  readonly overrides?: ReadonlyMap<string, string>;
};

type Loaded = { context: Context; snapshot: Snapshot; tx: EventTx };

async function withSnapshot<T>(deps: Deps, feature: string | undefined, work: (loaded: Loaded) => Promise<T>): Promise<T> {
  const context = await resolveContext(deps, feature);
  const store = deps.openStore(context.storePath);
  try {
    return await store.transaction(async (tx) => {
      const events = tx.read(context.feature);
      const state = fold(context.feature, events);
      const [tasks, config] = await Promise.all([state.runId === '-' ? [] : deps.orca.tasks(state.runId), deps.config.load(context.mainCheckout)]);
      const { worktree, mainCheckout, branch } = context;
      const { teamBin, skillsDir } = deps;
      return work({ context, snapshot: { state, events, tasks, worktree, mainCheckout, branch, config, teamBin, skillsDir }, tx });
    });
  } finally {
    store.close();
  }
}

export function runQuery<View>(deps: Deps, name: string, query: (snapshot: Snapshot) => View, options: RunOptions): Promise<View> {
  return deps.telemetry.span(`team.${name}`, {}, () => withSnapshot(deps, options.feature, ({ snapshot }) => Promise.resolve(query(snapshot))));
}

/** Exit code: 0 done, 1 refused. */
export function runCommand<Input>(deps: Deps, useCase: UseCase<Input>, input: Input, options: RunOptions): Promise<number> {
  const overrides = options.overrides ?? new Map<string, string>();
  return deps.telemetry.span(`team.${useCase.name}`, {}, async () => {
    const outcome = await withSnapshot(deps, options.feature, async ({ context, snapshot, tx }) => {
      const verdict = evaluate(useCase.policies, snapshot, input, new Set(overrides.keys()));
      if (verdict.denied) {
        return refused(deps, verdict.denied.message, `${verdict.denied.fix}, or --override ${verdict.denied.policy} --because "<why>"`);
      }
      const decision = useCase.decide(snapshot, input);
      if (decision.kind === 'refusal') {
        return refused(deps, decision.message, decision.fix);
      }
      const made = await applyEffects(deps, context, snapshot.state.runId, decision.effects);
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
      const recorded = tx.append(toRecord);
      const after = fold(context.feature, tx.read(context.feature));
      return { context, snapshot, recorded, after, warnings: verdict.warnings, notes: decision.notes };
    });
    if (typeof outcome === 'number') {
      return outcome;
    }
    await notify(deps, outcome.context, outcome.snapshot.config, outcome.recorded);
    printDone(deps, outcome, nextStep(outcome.after));
    return 0;
  });
}

function refused(deps: Deps, message: string, fix: string): number {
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

type Done = { readonly warnings: readonly Warning[]; readonly recorded: readonly TeamEvent[]; readonly notes: readonly string[] };

function printDone(deps: Deps, { warnings, recorded, notes }: Done, next: string): void {
  for (const warning of warnings) {
    deps.io.err(`team: warning [${warning.policy}] ${warning.message}\n  fix: ${warning.fix}\n`);
  }
  for (const event of recorded) {
    deps.io.out(`recorded ${event.type} #${String(event.seq)}\n`);
  }
  if (recorded.length === 0) {
    deps.io.out('no change: already recorded\n');
  }
  for (const note of notes) {
    deps.io.out(`${note}\n`);
  }
  deps.io.out(`next: ${next}\n`);
}
