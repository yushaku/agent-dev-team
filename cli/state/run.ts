// The Run, its Tasks and the facts of each written spec, checked before they are used or written back.
import { array, object, string, text } from '../config/json.ts';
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
  links?: Links;
};
/**
 * The Tasks a round Task works on, stored when team creates it: a review its builds, a fix the review it answers,
 * a re-review both. `dispatches` are the Builder Dispatches a review or re-review checks.
 */
export type Links = { builds?: string[]; review?: string; fix?: string; dispatches?: string[] };
type Work = Pick<Facts, 'ticket' | 'goal' | 'scope'>;
/** `tier` is set only on the Dispatch that started its worker: a later one on that terminal runs the same model. */
type Dispatch = Record<string, unknown> & { id: string; terminal?: string; n?: number; tier?: string; catalog?: string };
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
  return typeof d.id === 'string' && optional(d.terminal, 'string') && optional(d.tier, 'string') && optional(d.catalog, 'string') && optional(d.n, 'number');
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

/** The Task `ref` names, by ID or as the last dispatched one of a role, with its latest Dispatch. */
export function dispatchOf(tasks: [string, Task][], command: string, ref: string) {
  const [id = '', task] = tasks.find(([key]) => key === ref) ?? lastOfRole(tasks, ref) ?? [];
  const dispatch = task?.dispatches.at(-1);
  if (!task || !dispatch) {
    throw new Refusal(`${command}: no Dispatch recorded for ${ref}`);
  }
  return { id, task, dispatch };
}

/** A Reviewer Task that reviews work: a retro or any other Reviewer Task never counts as a review (decision 20). */
export const isReview = ([id, task]: [string, Task]) => task.role === 'reviewer' && ['review', 're-review'].includes(factsOf(task, `tasks.${id}`)?.kind ?? '');

/** The work a Task is for: its ticket, else its goal and scope. */
const workOf = ({ ticket, goal, scope }: Work) => ((ticket ?? goal) ? JSON.stringify([ticket, ticket ? null : [goal, scope]]) : undefined);

const factsAt = (tasks: [string, Task][], id: string | undefined) => {
  const record = tasks.find(([key]) => key === id)?.[1];
  return record ? factsOf(record, `tasks.${id ?? ''}`) : undefined;
};

/** The review Tasks a fix or re-review `id` answers: its stored review, and the one that answered, back to the first. */
export function priorReviews(tasks: [string, Task][], id: string) {
  const found = new Set<string>();
  for (let next = factsAt(tasks, id)?.links?.review; next && !found.has(next); next = factsAt(tasks, next)?.links?.review) {
    found.add(next);
  }
  return found;
}

/**
 * The links of a round spec written by hand (`team review`, `fix` and `rereview` name theirs): the latest
 * dispatched Tasks of the same work.
 */
export function linksFor(tasks: [string, Task][], kind: string, work: Work): Links | undefined {
  const key = workOf(work);
  const latest = (role: string, kinds: string[]) =>
    key === undefined
      ? undefined
      : dispatched(tasks).findLast(([id, task]) => {
          const f = task.role === role ? factsOf(task, `tasks.${id}`) : undefined;
          return f !== undefined && kinds.includes(f.kind) && workOf(f) === key;
        })?.[0];
  const review = () => latest('reviewer', ['review', 're-review']);
  if (kind === 'review') {
    const build = latest('builder', ['build', 'fix']);
    return build ? { builds: [build] } : undefined;
  }
  if (kind === 'fix') {
    const answered = review();
    return answered ? { review: answered } : undefined;
  }
  if (kind !== 're-review') {
    return undefined;
  }
  const fix = latest('builder', ['fix']);
  const answered = factsAt(tasks, fix)?.links?.review ?? review();
  return { ...(fix ? { fix } : {}), ...(answered ? { review: answered } : {}) };
}

/** Whether a round with `links` checks the Dispatch the Builder Task runs on now: after a retry, the new one is unreviewed. */
export const covers = ({ dispatches = [] }: Links, task: Task) => dispatches.includes(task.dispatches.at(-1)?.id ?? '');

/** The links of a round Task or spec: the named ones, else found by its work. */
export const linksOf = (tasks: [string, Task][], facts: Facts) => facts.links ?? linksFor(tasks, facts.kind, facts);

/** The links a round Task stores, looked up when `team task` creates it; a round without what it works on is refused. */
export function bindLinks(tasks: [string, Task][], facts: Facts): Links | undefined {
  const links = linksOf(tasks, facts) ?? {};
  const [needed, what] =
    new Map([
      ['review', [links.builds?.[0], 'a review needs the build it covers']],
      ['fix', [links.review, 'a fix needs the review it answers']],
      ['re-review', [links.fix && links.review, 'a re-review needs the fix it checks and the review that fix answers']],
    ]).get(facts.kind) ?? [];
  if (what && !needed) {
    throw new Refusal(`task: ${what} (dispatched, same ticket or goal and scope)`);
  }
  const fix = facts.kind === 'review' && links.builds?.find((id) => factsAt(tasks, id)?.kind === 'fix');
  if (fix) {
    throw new Refusal(`task: Builder Task ${fix} is a fix; use team rereview (by hand: --kind re-review --round N), which keeps the findings it answers`);
  }
  const checked = new Set([...(links.builds ?? []), links.fix]);
  const dispatches = tasks.filter(([id]) => checked.has(id)).flatMap(([, task]) => task.dispatches.at(-1)?.id ?? []);
  return what ? { ...links, ...(dispatches.length > 0 ? { dispatches } : {}) } : facts.links;
}

/** Whose worker `--reuse role` means: for a round, the Reviewer of the review answered or the Builder it checked. */
export function reuseFrom(tasks: [string, Task][], role: string, links: Links | undefined) {
  const checked = factsAt(tasks, links?.review)?.links;
  const id = role === 'reviewer' ? links?.review : (checked?.fix ?? checked?.builds?.[0]);
  return tasks.find(([key, task]) => key === id && task.role === role) ?? lastOfRole(tasks, role);
}

const isLinks = (value: unknown): value is Links | undefined => {
  const l = object(value);
  const id = (v: unknown) => v === undefined || typeof v === 'string';
  const ids = (v: unknown) => v === undefined || array(string)(v) !== undefined;
  return value === undefined || (isRecord(value) && id(l.review) && id(l.fix) && ids(l.builds) && ids(l.dispatches));
};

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
    isLinks(f.links) &&
    refs !== undefined &&
    typeof f.output === 'string';
  const { role, kind, round, cause, target, routing, output, ticket, goal, scope = null, selection = null, links } = f as Facts;
  const facts = { role, kind, round, cause, target, routing, refs: refs ?? [], output, ticket, goal, scope, selection };
  return valid ? { ...facts, ...(links ? { links } : {}) } : refuse(`${where} has malformed Task facts`);
}

/** `state` with `fields` set on Task `id`. */
export function withTask(state: State, id: string, fields: Record<string, unknown>): State {
  const tasks = object(state.tasks);
  return { ...state, tasks: { ...tasks, [id]: { ...object(tasks[id]), ...fields } } };
}

/** Facts of the specs `team spec` wrote, by real path. */
export function specsOf(state: State) {
  return state.specs === undefined || isRecord(state.specs) ? object(state.specs) : refuse('specs is not an object');
}

/** What run.json keeps of a Run that is over (`team close`, or the last QC verdict of a solo Run). */
export const closedRecord = (merged: boolean, worktreeRemoved: boolean) => ({
  at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  merged,
  worktreeRemoved,
});
