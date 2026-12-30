// Turns each project's Run events into Runs, Tickets and dispatch bars. Run facts are the events, read with the
// CLI's own domain; spans (packages/telemetry's contract, its README) only add who ran a dispatch and in which session.
// The session joins the dispatch to the ledger's usage.
import { checkRoles, reviewedRole, type ProjectConfig } from 'team-cli/domain/config';
import { field, type TeamEvent } from 'team-cli/domain/events';
import { gateWaits, ticketHistory, ticketNo, untilClosed } from 'team-cli/domain/state';
import type { Span } from 'telemetry';
import type { Bar, Dispatch, Gate, ProjectTotals, RunDetail, RunKey, RunSummary, Ticket, Totals, Usage, UsageTotal } from './protocol.ts';

/** What one dispatch asks the ledger: its session, from `fromMs` and before `toMs`; no `toMs` while nothing has ended it. */
interface Spent {
  agent: string;
  sessionId: string;
  fromMs: number;
  toMs?: number;
}

/** undefined when unknown. */
export type UsageOf = (spent: Spent) => Usage | undefined;

/** A checkout the telemetry store names, with what its `.team/` holds. */
export interface Project {
  path: string;
  config: ProjectConfig;
  events: TeamEvent[];
}

type StoredSpan = Span & { resource?: Span['attributes'] };

type Work = Dispatch & { ticket: string };

/** Who ran a dispatch and in which session, as far as the spans say. */
interface Ran {
  agent: string | null;
  model: string | null;
  sessionId: string | null;
}

type RanOf = (dispatched: TeamEvent, endMs: number | undefined) => Ran & { usage: Usage | null };

const projectOf = (span: StoredSpan) => span.attributes['team.project'] ?? span.resource?.['team.project'];

export const projectsOf = (spans: StoredSpan[]): string[] => [...new Set(spans.map((span) => projectOf(span)).filter((path) => typeof path === 'string'))];

const atMs = (event: TeamEvent): number => Date.parse(event.at);

/** Until `end`; without one, still running. */
const barOf = (start: TeamEvent, end: TeamEvent | undefined, now: number): Bar => ({
  startMs: atMs(start),
  endMs: end ? atMs(end) : now,
  running: end === undefined,
});

/** The spans about one dispatch: those of the commands that recorded it and its report, and those that name or link it. */
function spansOf(spans: Span[], dispatched: TeamEvent, report: TeamEvent | undefined): Span[] {
  const traces = new Set([dispatched.traceId, report?.traceId].filter((id) => id !== undefined));
  const dispatchId = field(dispatched, 'dispatch_id');
  return spans.filter(
    (span) => traces.has(span.traceId) || span.links.some((link) => link.traceId === dispatched.traceId) || span.attributes['team.dispatch_id'] === dispatchId,
  );
}

/** The first of these spans, or of their events, to say `name`. */
function said(spans: Span[], name: string): string | null {
  for (const attributes of spans.flatMap((span) => [span.attributes, ...span.events.map((event) => event.attributes)])) {
    const value = attributes[name];
    if (typeof value === 'string') {
      return value;
    }
  }
  return null;
}

function kindOf(config: ProjectConfig, role: string, round: number): Dispatch['kind'] {
  if (reviewedRole(config, role) !== undefined) {
    return 'review';
  }
  return round > 1 ? 'fix' : 'build';
}

const reportOf = (events: TeamEvent[], dispatched: TeamEvent): TeamEvent | undefined =>
  events.find((other) => other.type === 'report.submitted' && field(other, 'orca_task_id') === field(dispatched, 'orca_task_id'));

/**
 * A dispatch spent what its session did between its start and its report or its Run's close. A session can serve several
 * dispatches (a fix round sent to the same worker), so the next one's start ends it too: nothing is counted twice.
 * Session ids are each agent's own, so a session is the pair.
 */
function ranOf(events: TeamEvent[], spans: Span[], usageOf: UsageOf): RanOf {
  const ran = new Map(
    events
      .filter((event) => event.type === 'task.dispatched')
      .map((event): [TeamEvent, Ran] => {
        const own = spansOf(spans, event, reportOf(events, event));
        return [event, { agent: said(own, 'team.agent'), model: said(own, 'team.model'), sessionId: said(own, 'team.session_id') }];
      }),
  );
  const sessionOf = (event: TeamEvent): string => JSON.stringify([ran.get(event)?.agent, ran.get(event)?.sessionId]);
  const starts = Map.groupBy(ran.keys(), sessionOf);
  return (dispatched, endMs) => {
    const who = ran.get(dispatched) ?? { agent: null, model: null, sessionId: null };
    const { agent, sessionId } = who;
    if (agent === null || sessionId === null) {
      return { ...who, usage: null };
    }
    const shared = starts.get(sessionOf(dispatched)) ?? [];
    const next = shared.at(shared.indexOf(dispatched) + 1);
    const toMs = Math.min(endMs ?? Infinity, next ? atMs(next) : Infinity);
    const usage = usageOf({ agent, sessionId, fromMs: atMs(dispatched), ...(toMs !== Infinity && { toMs }) });
    return { ...who, usage: usage ?? null };
  };
}

interface Source {
  config: ProjectConfig;
  ran: RanOf;
  now: number;
}

/** Each runs until its own report or the Run's close: a later attempt does not stop an earlier worker. */
function dispatches(events: TeamEvent[], closed: TeamEvent | undefined, { config, ran, now }: Source): Work[] {
  return events
    .filter((event) => event.type === 'task.dispatched')
    .map((event) => {
      const report = reportOf(events, event);
      const end = report ?? closed;
      const role = field(event, 'role');
      const round = Number(event.data['round']);
      const { agent, model, usage } = ran(event, end && atMs(end));
      return {
        ...barOf(event, end, now),
        ticket: ticketNo(field(event, 'ticket')),
        kind: kindOf(config, role, round),
        role,
        round,
        attempt: Number(event.data['attempt']),
        catalog: field(event, 'catalog') || null,
        agent,
        model,
        verdict: report ? field(report, 'verdict') : null,
        usage,
      };
    });
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
const known = (values: (number | null | undefined)[]): number | null => {
  const found = values.filter((value) => typeof value === 'number');
  return found.length ? sum(found) : null;
};

/** Every dispatch without its usage, or without its cost, counts as unknown. */
function usageTotal(work: Work[]): UsageTotal {
  return {
    tokens: known(work.map((w) => w.usage?.tokens)),
    costUsd: known(work.map((w) => w.usage?.costUsd)),
    unknown: work.filter((w) => (w.usage?.costUsd ?? null) === null).length,
  };
}

const totals = (work: Work[], fixRounds: number): Totals => ({
  workerMs: sum(work.map((w) => w.endMs - w.startMs)),
  fixRounds,
  attempts: work.length,
  usage: usageTotal(work),
});

interface Run {
  summary: RunSummary;
  work: Work[];
  tickets: Ticket[];
  gates: Gate[];
}

/** `events` are one Run's, `started` its `run.started`. */
function toRun(path: string, started: TeamEvent, events: TeamEvent[], source: Source): Run {
  const { config, now } = source;
  const { feature, runId } = started;
  const closed = events.find((event) => event.type === 'run.closed');
  const work = dispatches(events, closed, source);
  const tickets = ticketHistory(events, checkRoles(config)).map(({ no, round }) => {
    const own = work.filter((w) => w.ticket === no);
    return {
      ticket: no,
      ...totals(own, round - 1),
      dispatches: own.map(({ ticket: _ticket, ...dispatch }) => dispatch),
    };
  });
  const gates = gateWaits(events).map(({ gate, opened, ended }) => ({ gate, ...barOf(opened, ended, now) }));
  const summary = {
    project: path,
    feature,
    runId,
    ...barOf(started, closed, now),
    ...totals(work, sum(tickets.map((ticket) => ticket.fixRounds))),
    tickets: tickets.length,
  };
  return { summary, work, tickets, gates };
}

function runsOf({ path, config, events }: Project, spans: StoredSpan[], usageOf: UsageOf, now: number): Run[] {
  const own = spans.filter((span) => projectOf(span) === path);
  const source = { config, ran: ranOf(events, own, usageOf), now };
  return events
    .filter((event) => event.type === 'run.started')
    .map((started) => {
      const own = [...untilClosed(events.filter((event) => event.feature === started.feature && event.runId === started.runId))];
      return toRun(path, started, own, source);
    });
}

export function runList(projects: Project[], spans: StoredSpan[], usageOf: UsageOf, now: number): { runs: RunSummary[]; projects: ProjectTotals[] } {
  const found = projects.map((project) => ({ path: project.path, runs: runsOf(project, spans, usageOf, now) })).filter(({ runs }) => runs.length > 0);
  return {
    runs: found
      .flatMap(({ runs }) => runs.map((run) => run.summary))
      .sort((a, b) => b.startMs - a.startMs)
      .slice(0, 100),
    projects: found.map(({ path, runs }) => {
      const each = runs.map((run) => run.summary);
      return {
        project: path,
        runs: runs.length,
        workerMs: sum(each.map((run) => run.workerMs)),
        // Ticket numbers repeat from Run to Run, so fix rounds add up per Run.
        fixRounds: sum(each.map((run) => run.fixRounds)),
        attempts: sum(each.map((run) => run.attempts)),
        usage: usageTotal(runs.flatMap((run) => run.work)),
      };
    }),
  };
}

/** null when the project's store has no such Run. */
export function runDetail(project: Project, key: RunKey, spans: StoredSpan[], usageOf: UsageOf, now: number): RunDetail | null {
  const run = runsOf(project, spans, usageOf, now).find(({ summary }) => summary.feature === key.feature && summary.runId === key.runId);
  return run ? { run: run.summary, tickets: run.tickets, gates: run.gates } : null;
}
