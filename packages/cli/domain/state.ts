// What `team` itself knows about a Run, folded from its events. Orca's Tasks are not copied here.
import { field, type TeamEvent } from './events.ts';
import type { OrcaPrompt } from './snapshot.ts';

type GateStatus = 'open' | 'approved' | 'rejected';

export type TicketState = {
  /** Two digits, as in the ticket's file name and `--ticket`: '01'. */
  readonly no: string;
  readonly blockedBy: readonly string[];
  /** The round the ticket is in: 1 from the start, one more at each `changes requested`. The next dispatch carries it. */
  readonly round: number;
  /** The Task a worker has and has not reported on. */
  readonly taskOut?: { readonly id: string; readonly role: string };
  /** The Task whose worker Orca reports ended with no report; it is not out. `status` is Orca's word for how. */
  readonly lost?: { readonly role: string; readonly status: string; readonly dispatchId: string };
  /** The latest report; it stays while a later Task is out. */
  readonly report?: { readonly role: string; readonly verdict: string };
  /** The commit of the feature branch that has this ticket; gone at its next builder report. */
  readonly integrated?: string;
  /** The latest builder verdict; other roles' reports leave it. */
  readonly build?: string;
  /** The latest verdict of each check role since the latest builder report. */
  readonly checks: Verdicts;
};

/** By check role. */
export type Verdicts = Readonly<Record<string, string>>;

/** A report that counted: its Task was the ticket's latest. `commit` is '' when none was given. */
export type Report = {
  readonly seq: number;
  readonly ticket: string;
  readonly role: string;
  readonly verdict: string;
  readonly path: string;
  readonly commit: string;
};

/** What one Task reported. */
export type Submission = {
  readonly seq: number;
  /** The Orca Task. */
  readonly task: string;
  /** From its dispatch to this report. */
  readonly ms: number;
  readonly ticket: string;
  readonly role: string;
  /** The round its Task was dispatched in. */
  readonly round: number;
  readonly verdict: string;
  readonly commit: string;
};

type Dispatched = Pick<Submission, 'ticket' | 'role' | 'round' | 'seq'> & { readonly at: string };

/** One integration of a ticket and the work its worklog covers: what was recorded since the one before. */
export type Integration = {
  readonly ticket: string;
  /** 1 for the ticket's first. */
  readonly n: number;
  readonly seq: number;
  readonly at: string;
  readonly work: readonly Submission[];
  /** Dispatches that had no report by then. */
  readonly unreported: number;
};

type Stage = 'planning' | 'gate1' | 'building' | 'reviewing' | 'fixing' | 'integrating' | 'judgement' | 'gate2' | 'closing' | 'closed';

type Facts = {
  readonly feature: string;
  /** The roles that review another's work, in config order. */
  readonly checkRoles: readonly string[];
  readonly runId: string;
  /** The feature branch and the one it started from; '' until `run.started`. */
  readonly branch: string;
  readonly base: string;
  readonly closed: boolean;
  readonly gates: Readonly<Record<string, GateStatus>>;
  /** By ticket number: where its latest dispatch ran. Events of an older CLI may give several tickets one path. */
  readonly workspaces: Readonly<Record<string, string>>;
  /** By worktree path: the ticket dispatched there last, whose work its HEAD holds. */
  readonly lastTicketIn: Readonly<Record<string, string>>;
  /** In ticket order. */
  readonly tickets: readonly TicketState[];
  /** Every time a ticket was recorded as merged, whatever happened to it since; oldest first. */
  readonly integrations: readonly Integration[];
  /** By ticket number: its file in the latest plan that had it. */
  readonly paths: Readonly<Record<string, string>>;
  /** By ticket number: its tracker task, the latest one recorded. */
  readonly links: Readonly<Record<string, string>>;
  /** The tracker ops recorded as made; a ticket's statuses only since its latest link. */
  readonly synced: readonly string[];
  /** Oldest first, also of tickets a later plan dropped. */
  readonly reports: readonly Report[];
  /** By Orca Task id: what each Task was dispatched as. */
  readonly dispatches: Readonly<Record<string, Dispatched>>;
  /** Every report, unlike `reports` also of a replaced Task: it happened, though it changes nothing of the ticket. */
  readonly submissions: readonly Submission[];
  readonly overrides: readonly string[];
};

type TaskOut = { readonly id: string; readonly role: string; readonly ticket: string; readonly workspace: string };

/** A worker Orca shows waiting for an answer. `ticket` and `role` are unknown for a Dispatch `team` did not record. */
export type Waiting = { readonly dispatchId: string; readonly ticket?: string; readonly role?: string } & (
  | { readonly on: 'question'; readonly messageId: string }
  | { readonly on: 'approval'; readonly prompt?: Pick<OrcaPrompt, 'id' | 'title' | 'approvable'> }
  | { readonly on: 'input' }
);

export type RunState = Facts & {
  readonly stage: Stage;
  /** Every Task a worker has not reported on, replaced ones and tickets a new plan dropped too; in ticket order, oldest first. */
  readonly tasksOut: readonly TaskOut[];
  /** Filled from Orca (domain/reconcile.ts); the events alone have none. */
  readonly waiting: readonly Waiting[];
};

export const dispatchedType = 'task.dispatched';

const noFacts = (feature: string, checkRoles: readonly string[]): Facts => ({
  feature,
  checkRoles,
  runId: '-',
  branch: '',
  base: '',
  closed: false,
  gates: {},
  workspaces: {},
  lastTicketIn: {},
  tickets: [],
  integrations: [],
  paths: {},
  links: {},
  synced: [],
  reports: [],
  dispatches: {},
  submissions: [],
  overrides: [],
});

/** The Task of a ticket and role a worker was given, also once a later one replaced it. */
export function taskOf(events: readonly TeamEvent[], step: { ticket: string; role: string; round: number; attempt: number }): TeamEvent | undefined {
  const no = ticketNo(step.ticket);
  return events.findLast(
    ({ type, data }) => type === dispatchedType && data.ticket === no && data.role === step.role && data.round === step.round && data.attempt === step.attempt,
  );
}

/** Events in `seq` order, already upcast. `runId` is '-' until `run.started`: Orca has no lookup from a worktree to its Run. */
export function fold(feature: string, events: readonly TeamEvent[], checkRoles: readonly string[]): RunState {
  const facts = events.reduce(apply, noFacts(feature, checkRoles));
  return { ...facts, tasksOut: tasksOutOf(events), waiting: [], stage: stageOf(facts) };
}

export type GateWait = {
  readonly gate: string;
  readonly opened: TeamEvent;
  /** The event that answered or voided the gate, or closed the Run; none while the PO is still awaited. */
  readonly ended?: TeamEvent;
};

/** The events up to the Run's close. Older builds of `team` recorded writes after it; no history counts them. */
export function untilClosed(events: readonly TeamEvent[]): readonly TeamEvent[] {
  const closed = events.findIndex(({ type }) => type === 'run.closed');
  return closed === -1 ? events : events.slice(0, closed + 1);
}

/** Every time a gate waited on the PO, oldest first. A gate waits exactly as long as the fold has it open. */
export function gateWaits(events: readonly TeamEvent[]): GateWait[] {
  const open = new Map<string, TeamEvent>();
  const ended: GateWait[] = [];
  let facts = noFacts('', []);
  for (const event of untilClosed(events)) {
    facts = apply(facts, event);
    for (const [gate, opened] of open) {
      if (facts.closed || facts.gates[gate] !== 'open') {
        ended.push({ gate, opened, ended: event });
        open.delete(gate);
      }
    }
    const gate = field(event, 'gate');
    if (event.type === 'gate.opened' && !open.has(gate)) {
      open.set(gate, event);
    }
  }
  const waiting = [...open].map(([gate, opened]) => ({ gate, opened }));
  return [...ended, ...waiting].sort((a, b) => a.opened.seq - b.opened.seq);
}

/** The current plan, and every ticket a later plan dropped after work went out on it, each as the fold last had it. */
export function ticketHistory(events: readonly TeamEvent[], checkRoles: readonly string[]): TicketState[] {
  const last = new Map<string, TicketState>();
  let facts = noFacts('', checkRoles);
  const counted = untilClosed(events);
  for (const event of counted) {
    facts = apply(facts, event);
    for (const ticket of facts.tickets) {
      last.set(ticket.no, ticket);
    }
  }
  const planned = new Set(facts.tickets.map(({ no }) => no));
  const worked = new Set(counted.filter(({ type }) => type === dispatchedType).map((event) => ticketNo(field(event, 'ticket'))));
  return inOrder([...last.values()].filter(({ no }) => planned.has(no) || worked.has(no)));
}

/** Every dispatch that has no report: a replaced worker runs until Orca says it ended. */
function tasksOutOf(events: readonly TeamEvent[]): TaskOut[] {
  const reported = new Set(events.filter(({ type }) => type === 'report.submitted').map((event) => field(event, 'orca_task_id')));
  const out = events
    .filter(({ type }) => type === dispatchedType)
    .map((event) => ({
      no: ticketNo(field(event, 'ticket')),
      id: field(event, 'orca_task_id'),
      role: field(event, 'role'),
      workspace: field(event, 'workspace'),
    }))
    .filter(({ id }) => id && !reported.has(id));
  return inOrder(out).map(({ no, ...task }) => ({ ...task, ticket: no }));
}

/** The Task out that keeps a worker off the ticket: its own, or one in the worktree the ticket works in. */
export function holderOf({ tasksOut, workspaces }: Pick<RunState, 'tasksOut' | 'workspaces'>, no: string): TaskOut | undefined {
  const path = workspaces[no];
  return tasksOut.find(({ ticket, workspace }) => ticket === no || (Boolean(path) && workspace === path));
}

function apply(facts: Facts, event: TeamEvent): Facts {
  switch (event.type) {
    case 'run.started': {
      return { ...facts, runId: event.runId, branch: field(event, 'branch'), base: field(event, 'base') };
    }
    case 'tickets.planned': {
      const plan = event.data.tickets as readonly { no: number | string; path?: string }[];
      const paths = Object.fromEntries(plan.flatMap(({ no, path }) => (path ? [[ticketNo(no), path]] : [])));
      return { ...facts, gates: withoutGate2(facts.gates), tickets: planned(facts.tickets, event), paths: { ...facts.paths, ...paths } };
    }
    case 'gate.opened': {
      return { ...facts, gates: { ...facts.gates, [field(event, 'gate')]: 'open' } };
    }
    case 'gate.resolved': {
      return { ...facts, gates: { ...facts.gates, [field(event, 'gate')]: event.data.approved === true ? 'approved' : 'rejected' } };
    }
    case 'task.dispatched': {
      const path = field(event, 'workspace');
      const no = ticketNo(field(event, 'ticket'));
      const workspaces = path ? { ...facts.workspaces, [no]: path } : facts.workspaces;
      const lastTicketIn = path ? { ...facts.lastTicketIn, [path]: no } : facts.lastTicketIn;
      const task = { ticket: no, role: field(event, 'role'), round: event.data.round as number, seq: event.seq, at: event.at };
      const dispatches = { ...facts.dispatches, [field(event, 'orca_task_id')]: task };
      return { ...facts, workspaces, lastTicketIn, dispatches, gates: withoutGate2(facts.gates), tickets: dispatched(facts.tickets, event) };
    }
    case 'report.submitted': {
      return withReport(withSubmission(facts, event), event);
    }
    case 'ticket.integrated': {
      const no = field(event, 'ticket');
      const commit = field(event, 'commit');
      const integrations = [...facts.integrations, integrationOf(facts, no, event)];
      return { ...facts, integrations, tickets: facts.tickets.map((ticket) => (ticket.no === no ? { ...ticket, integrated: commit } : ticket)) };
    }
    case 'tracker.synced': {
      const op = field(event, 'op');
      const task = field(event, 'task_id');
      // `create:<ticket>` and `link:<ticket>` name the ticket the task is of.
      const no = op.slice(op.indexOf(':') + 1);
      if (!task || facts.links[no] === task) {
        return { ...facts, synced: [...facts.synced, op] };
      }
      // A status recorded so far went to another task, if to any.
      const synced = facts.synced.filter((made) => !made.startsWith(`status:${no}:`));
      return { ...facts, links: { ...facts.links, [no]: task }, synced: [...synced, op] };
    }
    case 'policy.overridden': {
      return { ...facts, overrides: [...facts.overrides, field(event, 'policy')] };
    }
    // Findings and the team repo's inbox (domain/inbox.ts): the Run goes on as before.
    case 'retro.finding':
    case 'feedback.received':
    case 'feedback.triaged': {
      return facts;
    }
    case 'run.closed': {
      return { ...facts, closed: true };
    }
  }
}

/** Gate 2 covers only what was planned and built before it: a new plan or work sent out later needs a new one. */
const withoutGate2 = (gates: Facts['gates']): Facts['gates'] => Object.fromEntries(Object.entries(gates).filter(([gate]) => gate !== 'gate2'));

/** `tickets.planned` numbers tickets 1, 2; `task.dispatched` names them '01', '02'. */
export const ticketNo = (no: number | string): string => String(no).padStart(2, '0');

const inOrder = <T extends { readonly no: string }>(tickets: readonly T[]): T[] =>
  tickets.toSorted((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true }));

/** The new plan replaces the old one; a ticket in both keeps its progress. */
function planned(tickets: readonly TicketState[], event: TeamEvent): TicketState[] {
  const plan = event.data.tickets as readonly { no: number | string; blocked_by?: readonly (number | string)[] }[];
  return inOrder(
    plan.map(({ no, blocked_by = [] }) => ({
      round: 1,
      checks: {},
      ...tickets.find((ticket) => ticket.no === ticketNo(no)),
      no: ticketNo(no),
      blockedBy: blocked_by.map(ticketNo),
    })),
  );
}

function dispatched(tickets: readonly TicketState[], event: TeamEvent): TicketState[] {
  const no = ticketNo(field(event, 'ticket'));
  const ticket: TicketState = {
    // `team dispatch` refuses a ticket outside the plan; a recorded one still shows.
    ...(tickets.find((known) => known.no === no) ?? { no, blockedBy: [], checks: {} }),
    round: event.data.round as number,
    taskOut: { id: field(event, 'orca_task_id'), role: field(event, 'role') },
  };
  return inOrder([...tickets.filter((known) => known.no !== no), ticket]);
}

function withSubmission(facts: Facts, event: TeamEvent): Facts {
  const id = field(event, 'orca_task_id');
  if (!Object.hasOwn(facts.dispatches, id)) {
    return facts;
  }
  const { ticket, role, round, at } = facts.dispatches[id];
  const ms = Date.parse(event.at) - Date.parse(at);
  const submission = { ticket, role, round, task: id, ms, seq: event.seq, verdict: field(event, 'verdict'), commit: field(event, 'commit') };
  return { ...facts, submissions: [...facts.submissions, submission] };
}

function integrationOf({ integrations, submissions, dispatches }: Facts, ticket: string, { seq, at }: TeamEvent): Integration {
  const earlier = integrations.filter((known) => known.ticket === ticket);
  const since = earlier.at(-1)?.seq ?? 0;
  const reported = new Set(submissions.map(({ task }) => task));
  const unreported = Object.entries(dispatches).filter(([id, sent]) => sent.ticket === ticket && sent.seq > since && !reported.has(id)).length;
  const work = submissions.filter((given) => given.ticket === ticket && given.seq > since);
  return { ticket, n: earlier.length + 1, seq, at, work, unreported };
}

/** A report on a Task that a later dispatch replaced changes nothing of its ticket. */
function withReport(facts: Facts, event: TeamEvent): Facts {
  const ticket = facts.tickets.find(({ taskOut }) => taskOut?.id === field(event, 'orca_task_id'));
  if (!ticket?.taskOut) {
    return facts;
  }
  const { taskOut, integrated, ...rest } = ticket;
  const report = { role: taskOut.role, verdict: field(event, 'verdict') };
  const isCheck = facts.checkRoles.includes(report.role);
  // New code: every earlier verdict was about older code.
  const isBuild = report.role === builder;
  const before = isBuild ? {} : ticket.checks;
  const checks = isCheck ? { ...before, [report.role]: report.verdict } : before;
  // One fix round however many checks ask for it.
  const newRound = !asksChanges(ticket) && asksChanges({ checks });
  const after = {
    ...rest,
    ...(!isBuild && integrated !== undefined && { integrated }),
    ...(isBuild && { build: report.verdict }),
    report,
    checks,
    round: newRound ? ticket.round + 1 : ticket.round,
  };
  return {
    ...facts,
    tickets: facts.tickets.map((known) => (known === ticket ? after : known)),
    reports: [...facts.reports, { ...report, seq: event.seq, ticket: ticket.no, path: field(event, 'report_path'), commit: field(event, 'commit') }],
  };
}

export const builder = 'builder';
export const changesRequested = 'changes requested';

/** At least one check, and every one of them passed. */
export const allPass = (verdicts: Verdicts): boolean => Object.keys(verdicts).length > 0 && Object.values(verdicts).every((verdict) => verdict === 'pass');

export const passed = ({ checks }: TicketState): boolean => allPass(checks);

export const asksChanges = ({ checks }: Pick<TicketState, 'checks'>): boolean => Object.values(checks).includes(changesRequested);

export function stageOf({ closed, gates, tickets, checkRoles, workspaces }: Facts): Stage {
  if (closed) {
    return 'closed';
  }
  // Before any gate: the Orchestrator has nothing to do until the worker reports.
  const out = tickets.find(({ taskOut }) => taskOut);
  if (out) {
    return checkRoles.includes(out.taskOut?.role ?? '') ? 'reviewing' : 'building';
  }
  if (gates.gate1 !== 'approved') {
    return gates.gate1 === 'open' ? 'gate1' : 'planning';
  }
  // Before the tickets: they all passed, and the PO still wants something else.
  if (gates.gate2 === 'rejected') {
    return 'judgement';
  }
  if (tickets.every((ticket) => landed(ticket, workspaces))) {
    return gates.gate2 === 'approved' ? 'closing' : 'gate2';
  }
  const { decide, fix, review, build } = openWork(tickets, workspaces);
  if (decide.length > 0) {
    return 'judgement';
  }
  if (fix.length > 0) {
    return 'fixing';
  }
  if (review.length > 0) {
    return 'reviewing';
  }
  if (build.length > 0) {
    return 'building';
  }
  return tickets.some((ticket) => unmerged(ticket, workspaces)) ? 'integrating' : 'judgement';
}

/** Passed, and its worktree's work is not recorded in the feature branch. */
export const unmerged = (ticket: TicketState, workspaces: RunState['workspaces']): boolean =>
  passed(ticket) && ticket.integrated === undefined && Boolean(workspaces[ticket.no]);

/** Passed and in the feature branch: what a ticket it blocks waits for. */
export const landed = (ticket: TicketState, workspaces: RunState['workspaces']): boolean => passed(ticket) && !unmerged(ticket, workspaces);

/** The tickets that have not passed, by what each needs while no Task is out. A blocked one is in no list. */
export function openWork(tickets: readonly TicketState[], workspaces: RunState['workspaces']) {
  const left = tickets.filter((ticket) => !passed(ticket));
  const fix = left.filter((ticket) => asksChanges(ticket));
  const review = left.filter(({ build, checks }) => Object.keys(checks).length === 0 && build === 'implemented');
  const decide = left.filter((ticket) => ticket.report && !fix.includes(ticket) && !review.includes(ticket));
  const done = new Set(tickets.filter((ticket) => landed(ticket, workspaces)).map(({ no }) => no));
  const build = left.filter(({ report, blockedBy }) => !report && blockedBy.every((no) => done.has(no)));
  return { decide, fix, review, build };
}
