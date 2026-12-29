// `team dispatch <role> --ticket <NN>`: an Orca Task for the ticket's next step and a worker on it, in the feature's one worker worktree.
import type { ProjectConfig } from '../domain/config.ts';
import { field, type TeamEvent } from '../domain/events.ts';
import { type Picked, pickAlias } from '../domain/pick-alias.ts';
import { plan, refuse, type WorkerLaunch, workspaceKey } from '../domain/plan.ts';
import type { Policy } from '../domain/policy.ts';
import type { Snapshot } from '../domain/snapshot.ts';
import { changesRequested, isReport, passed, type Report, type RunState, ticketNo } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';
import { type Work, workerSpec } from '../domain/worker-spec.ts';

export type DispatchInput = { readonly role: string; readonly ticket: string; readonly catalog?: string; readonly tier?: string };

const builder = 'builder';
const implemented = 'implemented';
const dispatchedType = 'task.dispatched';
const taskIdField = 'orca_task_id';

const ticketOf = (state: RunState, input: DispatchInput) => state.tickets.find(({ no }) => no === ticketNo(input.ticket));
/** The role whose work `role` reviews; undefined for a role that does not review. */
const reviewedRole = (config: ProjectConfig, role: string): string | undefined => (Object.hasOwn(config.roles, role) ? config.roles[role].reviews : undefined);

type TaskOut = { readonly id: string; readonly role: string; readonly ticket: string };

/** The Task a worker of the feature still has. The latest dispatch counts too when a new plan dropped its ticket. */
function taskOutOf({ state, events }: Snapshot): TaskOut | undefined {
  const ticket = state.tickets.find(({ taskOut }) => taskOut);
  if (ticket?.taskOut) {
    return { ...ticket.taskOut, ticket: ticket.no };
  }
  const latest = events.findLast(({ type }) => type === dispatchedType);
  const id = latest && field(latest, taskIdField);
  return !latest || !id || events.some((event) => event.type === 'report.submitted' && field(event, taskIdField) === id)
    ? undefined
    : { id, role: field(latest, 'role'), ticket: field(latest, 'ticket') };
}

/** The feature has one worker worktree. */
const oneTaskPerWorktree: Policy<DispatchInput> = {
  id: 'one-task-per-worktree',
  severity: 'deny',
  check: (snapshot) => {
    const out = taskOutOf(snapshot);
    return out
      ? {
          message: `a worker still has ${out.id} (ticket ${out.ticket}, ${out.role}); two workers in the feature's worktree corrupt it`,
          fix: 'end the turn and wait for its team submit; if that worker is gone, stop it in Orca first',
        }
      : undefined;
  },
};

const ticketBlocked: Policy<DispatchInput> = {
  id: 'ticket-blocked',
  severity: 'warn',
  check: ({ state }, input) => {
    const ticket = ticketOf(state, input);
    const done = new Set(state.tickets.filter((known) => passed(known)).map(({ no }) => no));
    const waitsFor = ticket?.blockedBy.filter((no) => !done.has(no)) ?? [];
    return ticket && input.role === builder && waitsFor.length > 0
      ? {
          message: `ticket ${ticket.no} is blocked by tickets that have not passed: ${waitsFor.join(', ')}`,
          fix: 'finish those first (team status prints the next step)',
        }
      : undefined;
  },
};

const reviewWithoutBuild: Policy<DispatchInput> = {
  id: 'review-without-build',
  severity: 'warn',
  check: ({ state, config }, input) => {
    const reviewed = reviewedRole(config, input.role);
    const ticket = ticketOf(state, input);
    if (reviewed === undefined || !ticket || isReport(ticket.report, reviewed, implemented) || isReport(ticket.report, 'reviewer', 'inconclusive')) {
      return;
    }
    const latest = ticket.report ? `the latest report is ${ticket.report.role}: ${ticket.report.verdict}` : 'nothing was reported';
    return {
      message: `ticket ${ticket.no} has no new ${reviewed} work to review: ${latest}`,
      fix: `team dispatch ${reviewed} --ticket ${ticket.no} first`,
    };
  },
};

type PlannedTicket = { readonly no: number | string; readonly slug: string; readonly path: string };

const planOf = (events: readonly TeamEvent[]): readonly PlannedTicket[] =>
  (events.findLast(({ type }) => type === 'tickets.planned')?.data.tickets ?? []) as readonly PlannedTicket[];

const dispatchesOf = (events: readonly TeamEvent[], no: string): readonly TeamEvent[] =>
  events.filter((event) => event.type === dispatchedType && ticketNo(field(event, 'ticket')) === no);

const isPass = (report: Report): boolean => isReport(report, 'reviewer', 'pass');

/** The commit a passing review covered: its own `--commit`, else the build it reviewed. */
const passedCommit = (reports: readonly Report[], pass: Report): string =>
  pass.commit || (reports.findLast(({ ticket, role, seq }) => ticket === pass.ticket && role === builder && seq < pass.seq)?.commit ?? '');

/**
 * Where the work under review starts: at the last commit that passed before this ticket's work began, whichever ticket it was of.
 * Work on a ticket that had passed begins again after that pass. Undefined when nothing passed before.
 */
function reviewFrom({ state, events }: Snapshot, no: string, built: Report | undefined): string | undefined {
  const passes = state.reports.filter((report) => isPass(report));
  const ownPass = passes.findLast(({ ticket, seq }) => ticket === no && built !== undefined && seq < built.seq);
  const began = dispatchesOf(events, no).find(({ seq }) => seq > (ownPass?.seq ?? 0))?.seq ?? Infinity;
  return passes
    .filter(({ seq }) => seq < began)
    .map((pass) => passedCommit(state.reports, pass))
    .findLast(Boolean);
}

/** What the PO said when gate 2 was rejected, until a new plan or an approval; undefined otherwise. */
function rejectionOf(events: readonly TeamEvent[]): string | undefined {
  const last = events.findLast((event) => event.type === 'tickets.planned' || (event.type === 'gate.resolved' && field(event, 'gate') === 'gate2'));
  return last?.type === 'gate.resolved' && last.data.approved === false ? field(last, 'answer') : undefined;
}

/** What the worker is to do, from the reports so far. */
function workOf(snapshot: Snapshot, role: string, no: string, base: string): Work {
  const reports = snapshot.state.reports.filter(({ ticket }) => ticket === no);
  const reviewed = reviewedRole(snapshot.config, role);
  if (reviewed !== undefined) {
    const built = reports.findLast((report) => report.role === reviewed);
    return {
      kind: 'review',
      of: reviewed,
      from: reviewFrom(snapshot, no, built) ?? base,
      ...(built?.path && { report: built.path }),
      ...(built?.commit && { commit: built.commit }),
    };
  }
  // The last review that settled something, so a retry in a fix round still finds it, and work after a pass does not.
  const review = reports.findLast((report) => isPass(report) || isReport(report, 'reviewer', changesRequested));
  const report = role === builder && review && !isPass(review) ? review.path : undefined;
  const poAnswer = role === builder ? rejectionOf(snapshot.events) : undefined;
  return report || poAnswer ? { kind: 'fix', ...(report && { report }), ...(poAnswer && { poAnswer }) } : { kind: 'ticket' };
}

/** The worktree of the feature's earlier Tasks, else a new one off the feature branch. */
function worktreeOf({ state, events }: Snapshot, branch: string): WorkerLaunch['worktree'] {
  const path = events
    .filter(({ type }) => type === dispatchedType)
    .map((event) => field(event, 'workspace'))
    .findLast(Boolean);
  return path ? { path } : { newChild: state.feature, baseBranch: branch };
}

function pickNote(config: ProjectConfig, role: string, { alias, tier, fallback }: Picked): string {
  const why = tier ? `tier ${tier}` : '--catalog';
  return `${role} on ${alias} (${why}${fallback ? `, fallback from ${config.roles[role].tier}` : ''})`;
}

const absolute = (root: string, path: string): string => (path.startsWith('/') ? path : `${root}/${path.replace(/^(?:\.\/)+/, '')}`);

export const dispatch: UseCase<DispatchInput> = {
  name: 'dispatch',
  policies: [oneTaskPerWorktree, ticketBlocked, reviewWithoutBuild],
  decide: (snapshot, input) => {
    const { state, events, config, mainCheckout, skillsDir, teamBin } = snapshot;
    const { feature, runId } = state;
    const { role } = input;
    const started = events.find(({ type }) => type === 'run.started');
    if (!started) {
      return refuse(`feature "${feature}" has no Run`, `team init ${feature} --objective "<text>"`);
    }
    const no = ticketNo(input.ticket);
    const planned = planOf(events);
    const ticket = planned.find((known) => ticketNo(known.no) === no);
    if (!ticket) {
      const known = planned.map((one) => ticketNo(one.no)).join(', ');
      return refuse(
        `ticket ${no} is not in the plan`,
        known
          ? `--ticket with one of: ${known}; or re-scope: team gate open gate1 --material <spec>`
          : 'approve a plan first: team status prints the next step',
      );
    }
    const picked = pickAlias(config, role, input);
    if ('message' in picked) {
      return refuse(picked.message, picked.fix);
    }
    const round = ticketOf(state, input)?.round ?? 1;
    const attempt = 1 + dispatchesOf(events, no).filter((event) => field(event, 'role') === role && event.data.round === round).length;
    const key = `task:${feature}:${no}:${role}:${String(round)}:${String(attempt)}`;
    const workerKey = `worker:${key}`;
    const { alias, agent, model, effort, tier, fallback } = picked;
    const spec = workerSpec({
      feature,
      ticket: no,
      role,
      round,
      ticketFile: absolute(mainCheckout, ticket.path),
      skillsDir,
      teamBin,
      work: workOf(snapshot, role, no, field(started, 'base')),
    });
    return plan(
      (made) => [
        {
          type: dispatchedType,
          v: 1,
          feature,
          runId,
          actor: 'orchestrator',
          idemKey: key,
          data: {
            ticket: no,
            role,
            round,
            attempt,
            [taskIdField]: made.get(key),
            dispatch_id: made.get(workerKey),
            catalog: alias,
            ...(tier && { tier }),
            ...(fallback && { fallback }),
            workspace: made.get(workspaceKey(workerKey)),
          },
        },
      ],
      [
        { kind: 'orca.createTask', key, title: `${no} ${role} r${String(round)}: ${ticket.slug}`, spec },
        {
          kind: 'orca.startWorker',
          key: workerKey,
          taskKey: key,
          launch: { worktree: worktreeOf(snapshot, field(started, 'branch')), agent, ...(model && { model }), ...(effort && { effort }) },
        },
      ],
      [pickNote(config, role, picked)],
    );
  },
};
