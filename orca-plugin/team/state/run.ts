// The Run, its Tasks and the facts of each written spec, checked before they are used or written back.
import { array, object, string, text } from '../../ledger/json.ts';
import type { Routing } from '../config/catalog.ts';
import { Refusal } from '../config/refusal.ts';
import type { State } from './store.ts';

export type Facts = {
  role: string;
  kind: string;
  round: number | null;
  cause: string | null;
  target: string | null;
  routing: Routing | null;
  refs: string[];
  output: string;
  ticket: string | null;
  goal: string | null;
  /** Absent on records written before they were stored. */
  scope?: string | null;
  selection?: string | null;
};
/** `tier` is set only on the Dispatch that started its worker: a later one on that terminal runs the same model. */
type Dispatch = Record<string, unknown> & { id: string; terminal?: string; n?: number; tier?: string };
export type Task = Record<string, unknown> & { spec: string; role: string; dispatches: Dispatch[] };

const refuse = (what: string): never => {
  throw new Refusal(`run.json: ${what}; fix the file, nothing was changed`);
};

export function runInfo(state: State) {
  const workspace = object(state.workspace);
  const info = {
    run: text(state.run),
    main: text(state.main),
    routingLog: text(state.routingLog),
    path: text(workspace.path),
    branch: text(workspace.branch),
    selector: text(workspace.selector),
  };
  const missing = Object.entries(info).filter(([, value]) => !value);
  return missing.length === 0 ? info : refuse(`no ${missing.map(([key]) => key).join(', ')}`);
}

const isRecord = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isDispatch = (value: unknown): value is Dispatch => {
  const d = object(value);
  const optional = (v: unknown, type: string) => v === undefined || typeof v === type;
  return typeof d.id === 'string' && optional(d.terminal, 'string') && optional(d.tier, 'string') && optional(d.n, 'number');
};
const isTask = (value: unknown): value is Task => {
  const task = object(value);
  return typeof task.spec === 'string' && typeof task.role === 'string' && Array.isArray(task.dispatches) && task.dispatches.every((d) => isDispatch(d));
};

/** Every Task of run.json, in creation order. */
export function tasksOf(state: State): [string, Task][] {
  if (!isRecord(state.tasks)) {
    return refuse('tasks is not an object');
  }
  return Object.entries(object(state.tasks)).map(([id, task]) => (isTask(task) ? [id, task] : refuse(`tasks.${id} is not a Task record`)));
}

/** Tasks in Dispatch order, not creation order: tickets are often all created up front and dispatched one by one. */
export function dispatched(tasks: [string, Task][]) {
  return tasks.filter(([, t]) => t.dispatches.length > 0).toSorted(([, a], [, b]) => (a.dispatches.at(-1)?.n ?? 0) - (b.dispatches.at(-1)?.n ?? 0));
}

export const lastOfRole = (tasks: [string, Task][], role: string) => dispatched(tasks).findLast(([, t]) => t.role === role);

/** The work a Task is for: its ticket, else its goal and scope. */
const workOf = ({ ticket, goal, scope }: Facts) => ((ticket ?? goal) ? JSON.stringify([ticket, ticket ? null : [goal, scope]]) : undefined);

/** The review Tasks a fix or re-review `id` answers: the earlier ones of the same work, back to its first review. Refs never count. */
export function priorReviews(tasks: [string, Task][], id: string) {
  const at = tasks.findIndex(([key]) => key === id);
  const own = factsOf(tasks[at]?.[1], `tasks.${id}`);
  const found = new Set<string>();
  const work = own && (own.kind === 'fix' || own.kind === 're-review') ? workOf(own) : undefined;
  if (!work) {
    return found;
  }
  for (const [key, task] of tasks.slice(0, at).toReversed()) {
    const facts = task.role === 'reviewer' ? factsOf(task, `tasks.${key}`) : undefined;
    if (facts && workOf(facts) === work) {
      found.add(key);
      if (facts.kind !== 're-review') {
        break;
      }
    }
  }
  return found;
}

const nullable = (value: unknown) => value === null || typeof value === 'string';

function isRouting(value: unknown): value is Routing | null {
  const r = object(value);
  return value === null || (['tier', 'catalog', 'agent'].every((k) => typeof r[k] === 'string') && nullable(r.model) && nullable(r.effort));
}

/** The facts stored on a Task or a written spec; undefined: the record has none (a solo Task). */
export function factsOf(record: unknown, where: string): Facts | undefined {
  const f = object(record);
  if (f.kind === undefined) {
    return;
  }
  const refs = array(string)(f.refs);
  const valid =
    typeof f.role === 'string' &&
    typeof f.kind === 'string' &&
    (f.round === null || typeof f.round === 'number') &&
    [f.cause, f.target, f.ticket, f.goal, f.scope ?? null, f.selection ?? null].every((v) => nullable(v)) &&
    isRouting(f.routing) &&
    refs !== undefined &&
    typeof f.output === 'string';
  const { role, kind, round, cause, target, routing, output, ticket, goal, scope = null, selection = null } = f as Facts;
  return valid ? { role, kind, round, cause, target, routing, refs, output, ticket, goal, scope, selection } : refuse(`${where} has malformed Task facts`);
}

/** Facts of the specs `team spec` wrote, by real path. */
export function specsOf(state: State) {
  return state.specs === undefined || isRecord(state.specs) ? object(state.specs) : refuse('specs is not an object');
}
