import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { object, parse, text } from '../config/json.ts';
import { type Routing, routingFor } from '../config/catalog.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { readFindings } from '../records/finding.ts';
import { writeSkeleton } from '../report/skeleton.ts';
import { scoped } from '../report/verdict.ts';
import { headOf } from '../state/repo.ts';
import { checkReviewTerminal, checkReviewTier } from '../state/rules.ts';
import { covers, type Facts, factsOf, isReview, type Links, priorReviews, reuseFrom, runInfo, type Task, tasksOf } from '../state/run.ts';
import { readState, type State, updateState } from '../state/store.ts';
import { claudeWriteCheck } from '../workspace/sandbox.ts';
import type { Context } from './context.ts';
import type { DispatchFlags } from './dispatch.spec.ts';
import { open, openRun } from './feature.ts';
import { mark, say } from './output.ts';
import { specPath } from './spec.impl.ts';

/** A failure after the worker started: dispatching again would start a second one. */
export class Launched extends Refusal {}

/** Runs a local write that records a started worker. */
function recorded(dispatch: string, task: string, what: string, write: () => void) {
  try {
    write();
  } catch (error) {
    throw new Launched(
      `dispatch: Dispatch ${dispatch} of ${task} is running, but writing ${what} failed: ${(error as Error).message}. Do not dispatch again: fix the cause and record it by hand, or stop it first (orca orchestration worker-stop --dispatch ${dispatch}).`,
      { cause: error },
    );
  }
}

export function reuseTerminal(tasks: [string, Task][], role: string, links?: Links) {
  const terminal = reuseFrom(tasks, role, links)?.[1].dispatches.at(-1)?.terminal;
  if (!terminal) {
    throw new Refusal(`dispatch: --reuse ${role}: no ${role} worker terminal in run.json`);
  }
  return terminal;
}

export function checkFlags({ terminal, reuse, catalog }: DispatchFlags) {
  if (catalog && (terminal || reuse)) {
    throw new Refusal('dispatch: --catalog starts a new worker; it excludes --terminal and --reuse');
  }
  if (terminal && reuse) {
    throw new Refusal('dispatch: --terminal and --reuse are exclusive');
  }
}

function findTask(tasks: [string, Task][], dir: string, ref: string) {
  const spec = specPath(dir, ref);
  if (spec) {
    const found = tasks.findLast(([, t]) => t.spec === spec);
    if (!found) {
      throw new Refusal(`dispatch: no Task for ${spec}; run team task first`);
    }
    return found;
  }
  const found = tasks.find(([id]) => id === ref);
  if (!found) {
    throw new Refusal(`dispatch: ${ref} not in run.json`);
  }
  return found;
}

function workerArgs(run: string, id: string, routing: Routing, selector: string, terminal: string) {
  const args = ['orchestration', 'worker-start', '--run', run, '--task', id, '--keep-open'];
  if (terminal) {
    return [...args, '--terminal', terminal];
  }
  const effort = routing.effort ? ['--effort', routing.effort] : [];
  const model = routing.model ? ['--model', routing.model, ...effort] : [];
  return [...args, '--worktree', selector, '--agent', routing.agent, ...model];
}

/**
 * A started round records the reports it processes on their Tasks, from its stored links; here, so a dispatch
 * that recovers a refused worker-start records them too. A Builder Dispatch that replaced the one covered stays unprocessed.
 * A new build records the passed reviews before it, which no round command follows.
 */
function processed(state: State, { role, kind, round, links }: Facts, dir: string, workspace: string): State {
  const [sources, next] =
    new Map<string, [(string | undefined)[], string]>([
      ['review', [links?.builds ?? [], 'review']],
      ['fix', [[links?.review], `fix r${String(round)}`]],
      ['re-review', [[links?.fix], `re-review r${String(round)}`]],
    ]).get(kind) ?? [];
  const build = kind === 'build' && role === 'builder';
  if (!sources && !build) {
    return state;
  }
  const revision = headOf(workspace);
  const passed = (id: string, task: Task) => isReview([id, task]) && task.verdict === 'pass' && !task.processed;
  const settled = (id: string, task: Task) => {
    const report = text(task.output);
    const checked = sources ? sources.includes(id) && (task.role !== 'builder' || covers(links ?? {}, task)) : passed(id, task);
    return checked && task.verdict && report ? { ...task, processed: { report: relative(dir, report), revision, next: next ?? 'next build' } } : task;
  };
  return { ...state, tasks: Object.fromEntries(tasksOf(state).map(([id, task]) => [id, settled(id, task)])) };
}

const logged = (file: string, dispatch: string) =>
  existsSync(file) &&
  readFileSync(file, 'utf8')
    .split('\n')
    .some((line) => {
      try {
        return object(parse(line)).dispatch === dispatch;
      } catch {
        return false;
      }
    });

/** Returns the id of the new Dispatch. */
export function dispatchTask(named: string | undefined, ref: string, flags: DispatchFlags) {
  checkFlags(flags);
  const { dir, project } = open(named);
  const state = readState(dir);
  const info = runInfo(state);
  const tasks = tasksOf(state);
  const [id, record] = findTask(tasks, dir, ref);
  const facts = factsOf(record, `tasks.${id}`);
  const terminal = flags.reuse ? reuseTerminal(tasks, flags.reuse, facts?.links) : (flags.terminal ?? '');
  if (!facts?.routing) {
    throw new Refusal(`dispatch: ${id} has no Routing in run.json (not created by team task)`);
  }
  const routing = flags.catalog ? routingFor(project, record.role, flags.catalog, facts.routing.tier) : facts.routing;
  checkReviewTier(tasks, record.role, routing.tier);
  checkReviewTerminal(tasks, record.role, terminal);
  if (!terminal && routing.agent === 'claude') {
    claudeWriteCheck(info.main);
  }
  const result = object(orcaCall(workerArgs(info.run, id, routing, info.selector, terminal)));
  const dispatch = text(result.dispatchId);
  if (!dispatch) {
    throw new Refusal(`${JSON.stringify(result)}\nteam: dispatch: receipt has no dispatchId`);
  }
  const agent = text(result.agent) || routing.agent;
  recorded(dispatch, id, info.routingLog, () => {
    if (logged(info.routingLog, dispatch)) {
      return;
    }
    const entry = {
      task: id,
      dispatch,
      tier: routing.tier,
      catalog: routing.catalog,
      agent,
      model: text(result.model) || routing.model,
      effort: text(result.effort) || routing.effort,
    };
    appendFileSync(info.routingLog, JSON.stringify(entry) + '\n');
  });
  recorded(dispatch, id, 'run.json', () => {
    updateState(dir, (latest) => {
      const all = tasksOf(latest);
      const n = Math.max(0, ...all.flatMap(([, t]) => t.dispatches.map((d) => d.n ?? 0))) + 1;
      const task = all.find(([key]) => key === id)?.[1] ?? record;
      const started = terminal ? {} : { tier: routing.tier };
      const sent = { id: dispatch, terminal: text(result.terminal) || terminal, agent, catalog: routing.catalog, n, ...started };
      const dispatches = [...task.dispatches.filter((d) => d.id !== dispatch), sent];
      // A new worker starts without the verdict and submission of the last one, and its report is not processed yet.
      const { submitted: _submitted, verdict: _verdict, reason: _reason, processed: _processed, ...rest } = task;
      const next_ = { ...latest, tasks: { ...object(latest.tasks), [id]: { ...rest, dispatches } } };
      return processed(next_, facts, dir, info.path);
    });
  });
  recorded(dispatch, id, facts.output, () => {
    const about = { run: info.run, task: id, dispatch, workspace: info.path, branch: info.branch };
    writeSkeleton({
      path: facts.output,
      role: record.role,
      kind: facts.kind,
      findings: scoped(readFindings(dir), id, priorReviews(tasksOf(readState(dir)), id)),
      ...about,
    });
  });
  mark('dispatch', info.run, { task: id, dispatch });
  say(JSON.stringify({ task: id, dispatch, terminal: result.terminal ?? null, next: result.next ?? null }));
  return dispatch;
}

export function runDispatch(this: Context, flags: DispatchFlags, ref: string) {
  openRun(this.feature);
  dispatchTask(this.feature, ref, flags);
}
