// Applies a Plan's effects through the ports, then runs the hooks of the recorded events.
import type { ProjectConfig } from '../domain/config.ts';
import { assertShape } from '../domain/event-data.ts';
import type { NewEvent, TeamEvent } from '../domain/events.ts';
import { type AfterEffect, type Effect, type Made, type PlannedLaunch, type WorkerLaunch, workspaceKey } from '../domain/plan.ts';
import type { Context } from './context.ts';
import type { Deps } from './deps.ts';
import { inboxConfig, withInboxStore } from './inbox-store.ts';
import { complain } from './observe.ts';

/** Every recorded event names the trace of the command that recorded it. */
export function traced(deps: Deps, events: readonly NewEvent[]): readonly NewEvent[] {
  const traceId = deps.telemetry.traceId();
  return traceId ? events.map((event) => ({ ...event, traceId })) : events;
}

/** The ids and commits of earlier effects, in place of their keys. */
function launchOf({ worktree, ...agent }: PlannedLaunch, made: Made): WorkerLaunch {
  if ('path' in worktree) {
    return { ...agent, worktree };
  }
  const base = made.get(worktree.baseKey);
  if (!base) {
    throw new Error(`plan: the worktree ${worktree.newChild} needs ${worktree.baseKey} first`);
  }
  return { ...agent, worktree: { newChild: worktree.newChild, base } };
}

/** In order: a later effect may name an earlier one's `key`. Returns the ids the effects made. */
export async function applyEffects(deps: Deps, context: Context, runId: string, effects: readonly Effect[]): Promise<Made> {
  const made = new Map<string, string>();
  await effects.reduce(async (previous, effect) => {
    await previous;
    await applyOne(deps, context, runId, effect, made);
  }, Promise.resolve());
  return made;
}

async function applyOne(deps: Deps, context: Context, runId: string, effect: Effect, made: Map<string, string>): Promise<void> {
  switch (effect.kind) {
    case 'orca.createRun': {
      made.set(effect.key, await deps.orca.createRun(effect.objective));
      return;
    }
    case 'git.readCommit': {
      const commit = await deps.git.commit(context.mainCheckout, `refs/heads/${effect.branch}`);
      if (!commit) {
        throw new Error(`no commit for branch "${effect.branch}"; nothing was started\n  fix: restore the feature branch, then rerun`);
      }
      made.set(effect.key, commit);
      return;
    }
    case 'git.ensureBranch': {
      await deps.git.ensureBranch(context.worktree, effect.branch, effect.base);
      return;
    }
    case 'git.fastForward': {
      const commit = made.get(effect.commitKey);
      if (!commit) {
        throw new Error(`plan: ${effect.path} needs ${effect.commitKey} first`);
      }
      await deps.git.fastForward(effect.path, commit).catch((error: unknown) => {
        const why = (error as Error).message.replaceAll(/\s+/g, ' ');
        throw new Error(`${effect.path} cannot move to ${commit}: ${why}; nothing was started\n  fix: commit or clean what is there, then rerun`, {
          cause: error,
        });
      });
      return;
    }
    case 'orca.createTask': {
      made.set(effect.key, await deps.orca.createTask(runId, effect.title, effect.spec));
      return;
    }
    case 'orca.startWorker': {
      const taskId = made.get(effect.taskKey);
      if (!taskId) {
        throw new Error(`plan: ${effect.key} needs ${effect.taskKey} first`);
      }
      const { dispatchId, workspace } = await deps.orca.startWorker(runId, taskId, launchOf(effect.launch, made));
      made.set(effect.key, dispatchId);
      made.set(workspaceKey(effect.key), workspace);
      return;
    }
    case 'orca.followUp': {
      const { taskId, dispatchId } = await deps.orca.followUp(runId, effect.dispatchId, effect.subject, effect.spec).catch((error: unknown) => {
        throw new Error(`${(error as Error).message}; nothing was started\n  fix: ${effect.fresh}`, { cause: error });
      });
      made.set(effect.taskKey, taskId);
      made.set(effect.key, dispatchId);
      made.set(workspaceKey(effect.key), effect.workspace);
      return;
    }
    case 'git.merge': {
      const { branch, from, commit, tree, message } = effect;
      const merge = await deps.git.commitTree(context.mainCheckout, tree, [from, commit], message);
      await deps.git.moveBranch(context.mainCheckout, branch, from, merge);
      made.set(effect.key, merge);
      return;
    }
    case 'orca.removeWorktree': {
      await deps.orca.removeWorktree(effect.path, effect.discardUntracked);
    }
  }
}

/** After the commit. Throws at the first that fails: the caller runs the command again. */
export async function applyAfter(deps: Deps, effects: readonly AfterEffect[]): Promise<void> {
  await effects.reduce(async (previous, effect) => {
    await previous;
    await applyOneAfter(deps, effect);
  }, Promise.resolve());
}

async function applyOneAfter(deps: Deps, effect: AfterEffect): Promise<void> {
  const failed = effect.kind === 'orca.workerDone' ? 'worker_done not sent' : 'not in the team inbox';
  try {
    if (effect.kind === 'orca.workerDone') {
      await deps.orca.workerDone(effect.done);
    } else {
      assertShape([effect.event]);
      const config = inboxConfig(deps);
      const { recorded } = await withInboxStore(deps, (store) => store.append(traced(deps, [effect.event])));
      await notify(deps, { mainCheckout: deps.teamHome }, config, recorded);
    }
  } catch (error) {
    throw new Error(`${failed} (${(error as Error).message})`, { cause: error });
  }
}

/** After the commit, from the main checkout of the store that took the events: `.team/scripts/` is only there. A failing hook is reported, never undoes the command. */
export async function notify(deps: Deps, context: Pick<Context, 'mainCheckout'>, config: ProjectConfig, events: readonly TeamEvent[]): Promise<void> {
  const runner = deps.hooks(context.mainCheckout);
  const calls = events.flatMap((event) => (config.hooks[event.type] ?? []).map((hook) => ({ hook, event })));
  await calls.reduce(async (previous, { hook, event }) => {
    await previous;
    try {
      await (hook === 'tracker.sync' ? deps.tracker.sync(event) : runner.run(hook, event));
    } catch (error) {
      complain(deps, { message: `hook ${hook} on ${event.type} failed: ${(error as Error).message}` });
    }
  }, Promise.resolve());
}
