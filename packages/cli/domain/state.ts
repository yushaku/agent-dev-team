// What `team` itself knows about a Run, folded from its events. Orca's Tasks are not copied here.
import { field, type TeamEvent } from './events.ts';

type GateStatus = 'open' | 'approved' | 'rejected';

type TicketState = {
  /** Two digits, as in the ticket's file name and `--ticket`: '01'. */
  readonly no: string;
  readonly blockedBy: readonly string[];
  /** The round the ticket is in: 1 from the start, one more at each `changes requested`. The next dispatch carries it. */
  readonly round: number;
  /** The Task a worker has and has not reported on. */
  readonly taskOut?: { readonly id: string; readonly role: string };
  /** The latest report; it stays while a later Task is out. */
  readonly report?: { readonly role: string; readonly verdict: string };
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

/** Where the Run stands, with the ticket the next step is about. A `judgement` without a ticket: gate 2 was rejected, or no ticket can start. */
type Position =
  | { readonly stage: 'planning' | 'gate1' | 'gate2' | 'closing' | 'closed' }
  | { readonly stage: 'building' | 'reviewing' | 'fixing'; readonly ticket: TicketState }
  | { readonly stage: 'judgement'; readonly ticket?: TicketState };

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
  /** In ticket order. */
  readonly tickets: readonly TicketState[];
  /** Oldest first, also of tickets a later plan dropped. */
  readonly reports: readonly Report[];
  readonly overrides: readonly string[];
};

export type RunState = Facts & Position;

const noFacts = (feature: string, checkRoles: readonly string[]): Facts => ({
  feature,
  checkRoles,
  runId: '-',
  branch: '',
  base: '',
  closed: false,
  gates: {},
  tickets: [],
  reports: [],
  overrides: [],
});

/** Events in `seq` order, already upcast. `runId` is '-' until `run.started`: Orca has no lookup from a worktree to its Run. */
export function fold(feature: string, events: readonly TeamEvent[], checkRoles: readonly string[]): RunState {
  const facts = events.reduce(apply, noFacts(feature, checkRoles));
  return { ...facts, ...positionOf(facts) };
}

function apply(facts: Facts, event: TeamEvent): Facts {
  switch (event.type) {
    case 'run.started': {
      return { ...facts, runId: event.runId, branch: field(event, 'branch'), base: field(event, 'base') };
    }
    case 'tickets.planned': {
      return { ...facts, gates: withoutGate2(facts.gates), tickets: planned(facts.tickets, event) };
    }
    case 'gate.opened': {
      return { ...facts, gates: { ...facts.gates, [field(event, 'gate')]: 'open' } };
    }
    case 'gate.resolved': {
      return { ...facts, gates: { ...facts.gates, [field(event, 'gate')]: event.data.approved === true ? 'approved' : 'rejected' } };
    }
    case 'task.dispatched': {
      return { ...facts, gates: withoutGate2(facts.gates), tickets: dispatched(facts.tickets, event) };
    }
    case 'report.submitted': {
      return withReport(facts, event);
    }
    case 'policy.overridden': {
      return { ...facts, overrides: [...facts.overrides, field(event, 'policy')] };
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

const inOrder = (tickets: readonly TicketState[]): TicketState[] => tickets.toSorted((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true }));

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

/** A report on a Task that a later dispatch replaced changes nothing. */
function withReport(facts: Facts, event: TeamEvent): Facts {
  const ticket = facts.tickets.find(({ taskOut }) => taskOut?.id === field(event, 'orca_task_id'));
  if (!ticket?.taskOut) {
    return facts;
  }
  const { taskOut, ...rest } = ticket;
  const report = { role: taskOut.role, verdict: field(event, 'verdict') };
  const isCheck = facts.checkRoles.includes(report.role);
  // New code: every earlier verdict was about older code.
  const before = report.role === builder ? {} : ticket.checks;
  const checks = isCheck ? { ...before, [report.role]: report.verdict } : before;
  // One fix round however many checks ask for it.
  const newRound = !asksChanges(ticket) && asksChanges({ checks });
  const after = { ...rest, report, checks, round: newRound ? ticket.round + 1 : ticket.round };
  return {
    ...facts,
    tickets: facts.tickets.map((known) => (known === ticket ? after : known)),
    reports: [...facts.reports, { ...report, seq: event.seq, ticket: ticket.no, path: field(event, 'report_path'), commit: field(event, 'commit') }],
  };
}

/** The one worktree the feature's workers run in; undefined when nothing was dispatched. */
export const workerWorktree = (events: readonly TeamEvent[]): string | undefined =>
  events
    .filter(({ type }) => type === 'task.dispatched')
    .map((event) => field(event, 'workspace'))
    .findLast(Boolean);

export const builder = 'builder';
export const changesRequested = 'changes requested';

export const isReport = (report: TicketState['report'], role: string, verdict: string): boolean => report?.role === role && report.verdict === verdict;

/** At least one check, and every one of them passed. */
export const allPass = (verdicts: Verdicts): boolean => Object.keys(verdicts).length > 0 && Object.values(verdicts).every((verdict) => verdict === 'pass');

export const passed = ({ checks }: TicketState): boolean => allPass(checks);

export const asksChanges = ({ checks }: Pick<TicketState, 'checks'>): boolean => Object.values(checks).includes(changesRequested);

function positionOf({ closed, gates, tickets, checkRoles }: Facts): Position {
  if (closed) {
    return { stage: 'closed' };
  }
  // Before any gate: the Orchestrator has nothing to do until the worker reports.
  const out = tickets.find(({ taskOut }) => taskOut);
  if (out) {
    return { stage: checkRoles.includes(out.taskOut?.role ?? '') ? 'reviewing' : 'building', ticket: out };
  }
  if (gates.gate1 !== 'approved') {
    return { stage: gates.gate1 === 'open' ? 'gate1' : 'planning' };
  }
  // Before the tickets: they all passed, and the PO still wants something else.
  if (gates.gate2 === 'rejected') {
    return { stage: 'judgement' };
  }
  return ticketPosition(tickets) ?? { stage: gates.gate2 === 'approved' ? 'closing' : 'gate2' };
}

/** With no Task out: decide, fix and review what was started, then start a ticket. Undefined when every ticket passed. */
function ticketPosition(tickets: readonly TicketState[]): Position | undefined {
  const left = tickets.filter((ticket) => !passed(ticket));
  if (left.length === 0) {
    return undefined;
  }
  const toFix = left.filter((ticket) => asksChanges(ticket));
  const toReview = left.filter(({ report, checks }) => Object.keys(checks).length === 0 && isReport(report, builder, 'implemented'));
  const toDecide = left.find((ticket) => ticket.report && !toFix.includes(ticket) && !toReview.includes(ticket));
  if (toDecide) {
    return { stage: 'judgement', ticket: toDecide };
  }
  if (toFix[0]) {
    return { stage: 'fixing', ticket: toFix[0] };
  }
  if (toReview[0]) {
    return { stage: 'reviewing', ticket: toReview[0] };
  }
  const done = new Set(tickets.filter(passed).map(({ no }) => no));
  const ready = left.find(({ blockedBy }) => blockedBy.every((no) => done.has(no)));
  return ready ? { stage: 'building', ticket: ready } : { stage: 'judgement' };
}
