// `team dispatch <role> --ticket <NN>`: an Orca Task for the ticket's next step and a worker on it, in the ticket's worktree.
import { type Team, teamOf } from '../domain/command.ts';
import { type ProjectConfig, reviewedRole } from '../domain/config.ts';
import { field, type TeamEvent } from '../domain/events.ts';
import { absent, conflicting } from '../domain/integrate.ts';
import { type Picked, pickAlias } from '../domain/pick-alias.ts';
import { type Effect, plan, refuse, startCommitKey, type PlannedLaunch, workspaceKey } from '../domain/plan.ts';
import type { Policy } from '../domain/policy.ts';
import type { Snapshot, Worktree } from '../domain/snapshot.ts';
import { allPass, asksChanges, builder, changesRequested, dispatchedType, holderOf, landed, type Report, type RunState, ticketNo } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';
import { type Work, workerSpec } from '../domain/worker-spec.ts';

export type DispatchInput = {
  readonly role: string;
  readonly ticket: string;
  readonly catalog?: string;
  readonly tier?: string;
  /** A new worker even when the last one of this role could take the work. */
  readonly fresh?: boolean;
  /** The Orchestrator's decision since gate1, for this worker and every later one on the ticket. */
  readonly note?: string;
};

const implemented = 'implemented';
const taskIdField = 'orca_task_id';

const ticketOf = (state: RunState, input: DispatchInput) => state.tickets.find(({ no }) => no === ticketNo(input.ticket));

/** A worktree takes one worker. */
const oneTaskPerTicket: Policy<DispatchInput> = {
  id: 'one-task-per-ticket',
  severity: 'deny',
  check: ({ state }, input) => {
    const no = ticketNo(input.ticket);
    const out = holderOf(state, no);
    const where = out?.ticket === no ? "the ticket's worktree" : `${out?.workspace ?? ''}, where ticket ${no} works too,`;
    return out
      ? {
          message: `a worker still has ${out.id} (ticket ${out.ticket}, ${out.role}); two workers in ${where} corrupt it`,
          fix: 'end the turn and wait for its team submit; if that worker is gone, stop it in Orca first',
        }
      : undefined;
  },
};

const maxConcurrentAgents: Policy<DispatchInput> = {
  id: 'max-concurrent-agents',
  severity: 'deny',
  check: ({ state, config }) => {
    const out = state.tasksOut.length;
    return out >= config.maxAgents
      ? {
          message: `workers out: ${String(out)}, the limit is ${String(config.maxAgents)} (flow.max_concurrent_agents)`,
          fix: 'end the turn and wait for a team submit',
        }
      : undefined;
  },
};

const ticketBlocked: Policy<DispatchInput> = {
  id: 'ticket-blocked',
  severity: 'deny',
  check: ({ state, delivery }, input) => {
    const ticket = ticketOf(state, input);
    // Only the start: a ticket with a worktree already has its starting point.
    if (!ticket || state.workspaces[ticket.no]) {
      return;
    }
    const done = new Set(state.tickets.filter((known) => landed(known, state.workspaces) && !absent(delivery, known.no)).map(({ no }) => no));
    const waitsFor = ticket.blockedBy.filter((no) => !done.has(no));
    return waitsFor.length > 0
      ? {
          message: `ticket ${ticket.no} is blocked by tickets that have not passed and merged: ${waitsFor.join(', ')}`,
          fix: `finish those first (${teamOf(state.feature)('next')} lists what to do)`,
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
    if (reviewed === undefined || !ticket) {
      return;
    }
    const judged = Object.hasOwn(ticket.checks, input.role);
    const built = reviewed === builder ? ticket.build === implemented : ticket.report?.role === reviewed && ticket.report.verdict === implemented;
    // A build nobody sent back, that this role has not judged or could not settle.
    const fresh = judged ? ticket.checks[input.role] === 'inconclusive' : built || allPass(ticket.checks);
    if (fresh && !asksChanges(ticket)) {
      return;
    }
    const latest = ticket.report ? `the latest report is ${ticket.report.role}: ${ticket.report.verdict}` : 'nothing was reported';
    return {
      message: `ticket ${ticket.no} has no new ${reviewed} work to review: ${latest}`,
      fix: `${teamOf(state.feature)(`dispatch ${reviewed} --ticket ${ticket.no}`)} first`,
    };
  },
};

type PlannedTicket = { readonly no: number | string; readonly slug: string; readonly path: string };

const maxLabel = 40;
/** The slug only labels the Task in Orca: a long one is cut at a dash. */
const label = (slug: string): string => {
  if (slug.length <= maxLabel) {
    return slug;
  }
  const dash = slug.lastIndexOf('-', maxLabel);
  return `${slug.slice(0, dash > 0 ? dash : maxLabel)}…`;
};

const planOf = (events: readonly TeamEvent[]): readonly PlannedTicket[] =>
  (events.findLast(({ type }) => type === 'tickets.planned')?.data.tickets ?? []) as readonly PlannedTicket[];

const dispatchesOf = (events: readonly TeamEvent[], no: string): readonly TeamEvent[] =>
  events.filter((event) => event.type === dispatchedType && ticketNo(field(event, 'ticket')) === no);

/** The Orchestrator's notes of the ticket's dispatches, oldest first. They outlive a new plan: a decision never ends unsaid. */
const notesOf = (events: readonly TeamEvent[], no: string): readonly string[] => dispatchesOf(events, no).map((event) => field(event, 'note'));

/** What the checks settled (pass or changes requested) on the ticket's latest build that any of them settled. */
function settledChecks({ reports, checkRoles }: RunState, no: string): readonly Report[] {
  let build = new Map<string, Report>();
  let settled = build;
  for (const report of reports.filter(({ ticket }) => ticket === no)) {
    if (report.role === builder) {
      build = new Map();
    } else if (checkRoles.includes(report.role) && (report.verdict === 'pass' || report.verdict === changesRequested)) {
      build.set(report.role, report);
      settled = build;
    }
  }
  return [...settled.values()];
}

/** What the PO said when gate 2 was rejected, until a new plan or an approval; undefined otherwise. */
function rejectionOf(events: readonly TeamEvent[]): string | undefined {
  const last = events.findLast((event) => event.type === 'tickets.planned' || (event.type === 'gate.resolved' && field(event, 'gate') === 'gate2'));
  return last?.type === 'gate.resolved' && last.data.approved === false ? field(last, 'answer') : undefined;
}

function reviewOf(snapshot: Snapshot, reviewed: string, no: string): Work {
  const built = snapshot.state.reports.findLast((report) => report.ticket === no && report.role === reviewed);
  const earlier = dispatchesOf(snapshot.events, no);
  // The ticket's own branch: from where its worktree started. One not started yet starts at the feature branch;
  // a ticket an older CLI dispatched has no recorded start, and no other commit stands in for it.
  const start = earlier.length > 0 ? earlier.map((event) => field(event, 'start_commit')).find(Boolean) : snapshot.state.branch;
  // After the ticket's branch merged the feature branch, a range from the start would hold other tickets' work too.
  const work = snapshot.delivery?.tickets[no];
  const from = start && work?.base && work.base !== work.commit ? work.base : start;
  return {
    kind: 'review',
    of: reviewed,
    ...(from && { from }),
    ...(built?.path && { report: built.path }),
    ...(built?.commit && { commit: built.commit }),
  };
}

/** What the worker is to do, from the reports so far. */
function workOf(snapshot: Snapshot, role: string, no: string): Work {
  const reviewed = reviewedRole(snapshot.config, role);
  if (reviewed !== undefined) {
    return reviewOf(snapshot, reviewed, no);
  }
  // The last build a check settled, so a retry in a fix round still finds its reviews, and work after a pass does not.
  const asked = settledChecks(snapshot.state, no)
    .filter(({ verdict }) => verdict === changesRequested)
    .map(({ path }) => path);
  const reviews = role === builder ? asked : [];
  const poAnswer = role === builder ? rejectionOf(snapshot.events) : undefined;
  const merge = role === builder && conflicting(snapshot.delivery, no) ? snapshot.state.branch : undefined;
  return reviews.length > 0 || poAnswer || merge
    ? { kind: 'fix', reports: reviews, ...(poAnswer && { poAnswer }), ...(merge && { merge }) }
    : { kind: 'ticket' };
}

/** Every worktree a Task ran in, the latest first. */
const worktreesUsed = (events: readonly TeamEvent[]): readonly string[] => [
  ...new Set(
    events
      .filter(({ type }) => type === dispatchedType)
      .map((event) => field(event, 'workspace'))
      .filter(Boolean)
      .toReversed(),
  ),
];

/**
 * A worktree an earlier ticket finished in, for the next ticket to go on in: Git has its HEAD in the feature branch,
 * nothing in it is uncommitted, no Task is out there, and each ticket it holds passed and merged.
 * Tickets that run beside each other find none free, and get a worktree each.
 */
function freeWorktree({ state, events, delivery }: Snapshot): Worktree | undefined {
  const free = (worktree: Worktree | undefined): worktree is Worktree =>
    worktree?.head !== undefined &&
    worktree.error === undefined &&
    worktree.merged &&
    worktree.changes.length === 0 &&
    !worktree.isCurrent &&
    !state.tasksOut.some(({ workspace }) => workspace === worktree.path) &&
    state.tickets
      .filter(({ no }) => state.workspaces[no] === worktree.path)
      .every((ticket) => landed(ticket, state.workspaces) && !absent(delivery, ticket.no));
  return worktreesUsed(events)
    .map((path) => delivery?.worktrees.find((worktree) => worktree.path === path))
    .find(free);
}

/**
 * The latest Dispatch in this role in the worktree, when its worker can take the next step in its own session:
 * it is no longer out and ran on the alias picked now. `sameTicket`: it worked on this ticket.
 */
function sessionToFollow(
  { state, events }: Snapshot,
  input: DispatchInput,
  alias: string,
  workspace: string | undefined,
): { readonly dispatchId: string; readonly workspace: string; readonly sameTicket: boolean } | undefined {
  const last = events.findLast((event) => event.type === dispatchedType && field(event, 'role') === input.role && field(event, 'workspace') === workspace);
  const dispatchId = last && field(last, 'dispatch_id');
  if (input.fresh || !last || !dispatchId || !workspace || field(last, 'catalog') !== alias) {
    return undefined;
  }
  const out = state.tasksOut.some(({ id }) => id === field(last, taskIdField));
  return out ? undefined : { dispatchId, workspace, sameTicket: ticketNo(field(last, 'ticket')) === ticketNo(input.ticket) };
}

const heldBy = (state: RunState, path: string): string => {
  const held = state.tickets.filter(({ no }) => state.workspaces[no] === path).map(({ no }) => no);
  return held.length > 0 ? `ticket ${held.join(', ')}` : 'earlier work';
};

function pickNote(config: ProjectConfig, role: string, { alias, tier, fallback }: Picked): string {
  const why = tier ? `tier ${tier}` : '--catalog';
  return `${role} on ${alias} (${why}${fallback ? `, fallback from ${config.roles[role].tier}` : ''})`;
}

const absolute = (root: string, path: string): string => (path.startsWith('/') ? path : `${root}/${path.replace(/^(?:\.\/)+/, '')}`);

function notPlanned(team: Team, planned: readonly PlannedTicket[], no: string) {
  const known = planned.map((one) => ticketNo(one.no)).join(', ');
  return refuse(
    `ticket ${no} is not in the plan`,
    known
      ? `--ticket with one of: ${known}; or re-scope: ${team('gate open gate1')} --material <spec>`
      : `approve a plan first: ${team('next')} lists what to do`,
  );
}

export const dispatch: UseCase<DispatchInput> = {
  name: 'dispatch',
  // Whether an earlier ticket's worktree is clean enough to go on in.
  readsChanges: true,
  policies: [oneTaskPerTicket, maxConcurrentAgents, ticketBlocked, reviewWithoutBuild],
  decide: (snapshot, input) => {
    const { state, events, config, mainCheckout, skillsDir, teamBin } = snapshot;
    const { feature, runId } = state;
    const { role } = input;
    const team = teamOf(feature);
    const no = ticketNo(input.ticket);
    const planned = planOf(events);
    const ticket = planned.find((known) => ticketNo(known.no) === no);
    if (!ticket) {
      return notPlanned(team, planned, no);
    }
    const { note } = input;
    if (note !== undefined && !note.trim()) {
      return refuse('--note is empty', '--note "<what you decided>"');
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
    const startKey = startCommitKey(workerKey);
    const own = state.workspaces[no];
    const lane = own ? undefined : freeWorktree(snapshot);
    const path = lane?.path ?? own;
    const worktree: PlannedLaunch['worktree'] = path ? { path } : { newChild: `${feature}-${no}`, baseKey: startKey };
    const follow = sessionToFollow(snapshot, input, alias, path);
    const title = `${no} ${role} r${String(round)}: ${label(ticket.slug)}`;
    const spec = workerSpec({
      feature,
      ticket: no,
      role,
      skill: config.roles[role].skill,
      round,
      attempt,
      ticketFile: absolute(mainCheckout, ticket.path),
      skillsDir,
      teamBin,
      work: workOf(snapshot, role, no),
      notes: [...notesOf(events, no), note ?? ''].filter(Boolean),
      followUp: follow?.sameTicket,
    });
    // First, so that a failed lookup leaves nothing in Orca. The worktree starts at this commit, wherever the branch moves.
    const startEffects: Effect[] = own
      ? []
      : [
          { kind: 'git.readCommit', key: startKey, branch: state.branch },
          ...(lane ? [{ kind: 'git.fastForward' as const, path: lane.path, commitKey: startKey }] : []),
        ];
    const launchEffects: Effect[] = follow
      ? [
          {
            kind: 'orca.followUp',
            key: workerKey,
            taskKey: key,
            dispatchId: follow.dispatchId,
            workspace: follow.workspace,
            subject: title,
            spec,
            fresh: `${team(`dispatch ${role} --ticket ${no}`)} --fresh`,
          },
        ]
      : [
          { kind: 'orca.createTask', key, title, spec },
          { kind: 'orca.startWorker', key: workerKey, taskKey: key, launch: { worktree, agent, ...(model && { model }), ...(effort && { effort }) } },
        ];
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
            // What it was launched with: the alias may name something else by the time the worker reports.
            agent,
            ...(model && { model }),
            ...(tier && { tier }),
            ...(fallback && { fallback }),
            workspace: made.get(workspaceKey(workerKey)),
            ...(made.has(startKey) && { start_commit: made.get(startKey) }),
            ...(note && { note }),
            ...(follow && { follow_up_of: follow.dispatchId }),
          },
        },
      ],
      {
        effects: [...startEffects, ...launchEffects],
        notes: [
          pickNote(config, role, picked),
          ...(lane ? [`in ${lane.path}, where ${heldBy(state, lane.path)} finished, moved to ${state.branch}`] : []),
          ...(follow ? [`in the session of ${follow.dispatchId}, the last ${role} there (--fresh for a new worker)`] : []),
        ],
      },
    );
  },
};
