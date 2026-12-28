// review, fix and rereview: each reads the stored verdict of the Task before it, starts the next one and records
// the processed report on that Task. Nothing is read from a report's or a spec's text.
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { precheck } from '../checks/precheck.ts';
import { object, text } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { type Finding, readFindings } from '../records/finding.ts';
import { skeletonMark } from '../report/markdown.ts';
import { scoped } from '../report/verdict.ts';
import { commitOf, headOf, isAncestor, shortOf } from '../state/repo.ts';
import { dispatched, type Facts, factsOf, isReview, type Links, priorReviews, runInfo, type Task, tasksOf } from '../state/run.ts';
import { readState } from '../state/store.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import type { FixFlags } from './fix.spec.ts';
import type { ReviewFlags, RoundFlags } from './review.spec.ts';
import { refuseFill } from './spec.impl.ts';
import { runStart } from './start.impl.ts';
import type { StartFlags } from './start.spec.ts';

type Entry = [string, Task];

/** The feature with its last build or fix and its last review. */
export function round(named: string | undefined) {
  const { dir, project } = open(named);
  const state = readState(dir);
  const info = runInfo(state);
  const tasks = tasksOf(state);
  const order = dispatched(tasks);
  return {
    dir,
    project,
    info,
    tasks,
    order,
    base: text(object(state.workspace).base) || project.base,
    // A retro or other Builder Task is no build and no fix.
    builder: order.findLast(([id, t]) => t.role === 'builder' && ['build', 'fix'].includes(factsOf(t, `tasks.${id}`)?.kind ?? '')),
    review: order.findLast((entry) => isReview(entry)),
  };
}

export function factsIn([id, task]: Entry) {
  const facts = factsOf(task, `tasks.${id}`);
  if (!facts) {
    throw new Refusal(`run.json: ${id} has no Task facts`);
  }
  return facts;
}

/** Whether a worker wrote the report: it exists and is no prefilled one. */
export const written = (path: string) =>
  existsSync(path) &&
  !readFileSync(path, 'utf8')
    .split('\n')
    .some((l) => l.startsWith(skeletonMark));

/** Refuses unless `entry` was submitted with the verdict `want`. */
export function checkVerdict(what: string, entry: Entry, want: string) {
  const [id, task] = entry;
  const got = text(task.verdict);
  if (got === want) {
    return;
  }
  if (got) {
    throw new Refusal(`${what} ${id} is "${got}", not ${want}`);
  }
  const { output } = factsIn(entry);
  const state = written(output) ? 'not submitted' : 'missing';
  throw new Refusal(`${what} ${id} has no stored verdict; ${task.role} report ${state}: ${output} (the worker ends with team submit)`);
}

/** The work a round continues: exactly what the earlier Task was written with, so the review chain holds. */
const workOf = ({ ticket, goal, scope }: Facts) => (ticket ? { ticket } : { goal: goal ?? '', scope: scope ?? '' });

/** A review covers one Dispatch of the Builder Task: after a retry, the new one is still unreviewed. */
const sameDispatch = (l: Links, [, task]: Entry) => l.dispatch === task.dispatches.at(-1)?.id;

/** Refuses when a dispatched Task already links to `source`: that round was started. */
function checkNotFollowed(command: string, order: Entry[], source: Entry, links: (l: Links) => boolean) {
  const later = order.find(([id, t]) => links(factsOf(t, `tasks.${id}`)?.links ?? {}));
  if (later) {
    throw new Refusal(`${command}: ${later[1].role} Task ${later[0]} already follows ${source[1].role} Task ${source[0]}`);
  }
}

/** The findings a round still has to settle for review `id`, Standards first. */
function openFindings(dir: string, tasks: Entry[], id: string) {
  const order = (f: Finding) => (f.axis === 'standards' ? 0 : 1);
  return scoped(readFindings(dir), id, priorReviews(tasks, id))
    .filter((f) => f.status !== 'resolved')
    .toSorted((a, b) => order(a) - order(b))
    .map((f) => `${f.id} ${f.severity === 'must' ? 'Must fix' : 'Should fix'}`)
    .join(', ');
}

type Started = StartFlags & { readonly kind?: string };

function start(context: Context, command: string, role: string, links: Links, flags: Started, extra: RoundFlags) {
  refuseFill(command, extra);
  runStart.call(
    context,
    {
      ...flags,
      selection: extra.selection ?? flags.selection ?? '',
      constraint: [...(flags.constraint ?? []), ...(extra.constraint ?? [])],
      ref: [...(flags.ref ?? []), ...(extra.ref ?? [])],
      skill: [...(extra.skill ?? [])],
    },
    role,
    links,
  );
}

/** The revision the next review starts from: the last passed review's, while it is in the branch. */
export function passed(order: Entry[], path: string) {
  const entry = order.findLast((e) => isReview(e) && e[1].verdict === 'pass' && factsIn(e).target);
  if (!entry) {
    return { at: -1, base: '' };
  }
  const sha = commitOf(path, factsIn(entry).target ?? '');
  return { at: order.indexOf(entry), base: sha && isAncestor(path, sha, 'HEAD') ? shortOf(path, sha, 7) : '' };
}

/** Runs precheck of base...head: its lines go to stderr, the log is returned. Must lines do not stop a review. */
function prechecked(at: ReturnType<typeof round>, base: string, head: string, ticket: string | null) {
  const { log, text: lines } = precheck({ workspace: at.info.path, dir: at.dir, base, branch: at.base, at: head, ticket });
  process.stderr.write(`${lines}\n`);
  return log;
}

export function runReview(this: Context, flags: ReviewFlags) {
  refuseFill('review', flags);
  const at = round(this.feature);
  const { info, order, builder } = at;
  if (!builder) {
    throw new Refusal('review: no dispatched builder Task in run.json');
  }
  const facts = factsIn(builder);
  if (facts.kind === 'fix') {
    throw new Refusal(`review: Builder Task ${builder[0]} is a fix; use team rereview`);
  }
  checkNotFollowed('review', order, builder, (l) => (l.builds?.includes(builder[0]) ?? false) && sameDispatch(l, builder));
  checkVerdict('review: build', builder, 'implemented');
  const last = passed(order, info.path);
  const base = flags.base || last.base || at.base;
  if (!commitOf(info.path, base)) {
    throw new Refusal(`review: base ${base} is not a commit in ${info.path}`);
  }
  // Every build since the last pass is in the range: name those reports and tickets too.
  const earlier = order
    .slice(last.at + 1)
    .filter((entry) => entry[0] !== builder[0] && entry[1].role === 'builder' && factsIn(entry).kind === 'build')
    .filter((entry) => written(factsIn(entry).output));
  const others = earlier.map((entry) => factsIn(entry));
  const tickets = others.flatMap((f) => f.ticket ?? []);
  const more = tickets.map((t) => basename(t)).join(', ');
  const head = headOf(info.path);
  const log = prechecked(at, base, head, facts.ticket);
  const range = `${base}...${shortOf(info.path, head, 7)}`;
  const report = facts.output;
  start(
    this,
    'review',
    'reviewer',
    { builds: [builder[0], ...earlier.map(([id]) => id)] },
    {
      ...workOf(facts),
      catalog: flags.catalog,
      ...(flags.tier ? { tier: flags.tier } : {}),
      target: head,
      selection: `Reviewer: ${flags.catalog}`,
      ref: [report, log, ...others.flatMap((f) => [f.output, ...(f.ticket ? [f.ticket] : [])])],
      constraint: [
        `Review ${range} (git diff ${range}). Builder report: ${report}.${more ? ` Also in this range, review them too: ${more} (Refs).` : ''} Precheck log in Refs: judge its must/look lines, do not redo those checks. Read-only: no edits, no commits.`,
      ],
    },
    flags,
  );
}

export function runFix(this: Context, flags: FixFlags) {
  refuseFill('fix', flags);
  const at = round(this.feature);
  const { order, review } = at;
  if (!review) {
    throw new Refusal('fix: no dispatched review Task in run.json');
  }
  // Only a fix stores a review link on a Builder Task.
  const fixes = order.filter(([, t]) => t.role === 'builder');
  checkNotFollowed('fix', fixes, review, (l) => l.review === review[0]);
  checkVerdict('fix: review', review, 'changes requested');
  const facts = factsIn(review);
  const next = (facts.round ?? 0) + 1;
  if (flags.round && flags.round !== String(next)) {
    throw new Refusal(`fix: --round ${flags.round} is not the next round ${String(next)}`);
  }
  if (!flags.round && next > 2) {
    throw new Refusal(`fix: round ${String(next)} would follow two failed fix rounds; ask the PO. After approval: team fix --round ${String(next)}`);
  }
  const n = String(next);
  const listed = openFindings(at.dir, at.tasks, review[0]) || 'none listed';
  start(
    this,
    'fix',
    'builder',
    { review: review[0] },
    {
      ...workOf(facts),
      kind: 'fix',
      round: n,
      cause: flags.cause ?? 'defect',
      reuse: 'builder',
      selection: `same Builder, fix round ${n}`,
      ref: [facts.output],
      constraint: [
        `Fix round ${n}: answer every Must fix in ${facts.output} (reproduce and fix, or reject with evidence); amend into the commits they correct. Open findings: ${listed}.`,
      ],
    },
    flags,
  );
}

/** How the Reviewer sees what changed since the reviewed revision. */
function delta(path: string, reviewed: string | null, base: string, head: string) {
  const short = shortOf(path, head, 7);
  if (!reviewed || !commitOf(path, reviewed)) {
    return `reviewed revision unknown; review ${base}...${short}`;
  }
  const from = reviewed.slice(0, 9);
  return isAncestor(path, reviewed, head) ? `git diff ${from}..${short}` : `history rewritten, git range-diff ${base}..${from} ${base}..${short}`;
}

export function runRereview(this: Context, flags: RoundFlags) {
  refuseFill('rereview', flags);
  const at = round(this.feature);
  const { info, order, builder } = at;
  if (!builder) {
    throw new Refusal('rereview: no dispatched builder Task in run.json');
  }
  const facts = factsIn(builder);
  if (facts.kind !== 'fix') {
    throw new Refusal(`rereview: Builder Task ${builder[0]} is ${facts.kind}, not a fix; a first review is team review`);
  }
  checkNotFollowed('rereview', order, builder, (l) => l.fix === builder[0] && sameDispatch(l, builder));
  checkVerdict('rereview: fix', builder, 'implemented');
  const review = at.tasks.find(([id]) => id === facts.links?.review);
  if (!review) {
    throw new Refusal(`rereview: fix Task ${builder[0]} answers no review; start a fix with team fix`);
  }
  const prior = factsIn(review);
  const n = String(facts.round ?? 1);
  const head = headOf(info.path);
  const log = prechecked(at, passed(order, info.path).base || at.base, head, facts.ticket);
  start(
    this,
    'rereview',
    'reviewer',
    { fix: builder[0], review: review[0] },
    {
      ...workOf(facts),
      kind: 're-review',
      round: n,
      reuse: 'reviewer',
      target: head,
      selection: `same Reviewer, scoped re-review round ${n}`,
      ref: [prior.output, facts.output, log],
      constraint: [
        `Scoped re-review round ${n} at ${shortOf(info.path, head, 7)}. Prior findings: ${openFindings(at.dir, at.tasks, review[0]) || 'none listed'}; mark each resolved or not with file:line. Fix delta: ${delta(info.path, prior.target, at.base, head)}. New findings only for problems the fix introduced; judge the precheck log's must/look lines (Refs); run team verify --reuse first.`,
      ],
    },
    flags,
  );
}
