// Turns each project's Run events into Runs, Tickets and dispatch bars. Run facts are the events, read with the
// CLI's own domain; spans (packages/telemetry's contract, its README) only add who ran a dispatch.
import { field, type TeamEvent } from 'team-cli/domain/events';
import { gateWaits, ticketHistory, ticketNo, untilClosed } from 'team-cli/domain/state';
import type { Span } from 'telemetry';
import type { Bar, Dispatch, Gate, ProjectFailure, ProjectTotals, RunDetail, RunKey, RunSummary, Ticket, Totals } from './protocol.ts';

/** A checkout the telemetry store names, with its exported events and which of its roles review. */
export interface Project {
  path: string;
  reviewRoles: readonly string[];
  events: TeamEvent[];
}

type StoredSpan = Span & { resource?: Span['attributes'] };

type Work = Dispatch & { ticket: string };

const projectOf = (span: StoredSpan) => span.attributes['team.project'] ?? span.resource?.['team.project'];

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

function kindOf(reviewRoles: readonly string[], role: string, round: number): Dispatch['kind'] {
  if (reviewRoles.includes(role)) {
    return 'review';
  }
  return round > 1 ? 'fix' : 'build';
}

const reportOf = (events: TeamEvent[], dispatched: TeamEvent): TeamEvent | undefined =>
  events.find((other) => other.type === 'report.submitted' && field(other, 'orca_task_id') === field(dispatched, 'orca_task_id'));

interface Source {
  reviewRoles: readonly string[];
  spans: Span[];
  now: number;
}

/** Each runs until its own report or the Run's close: a later attempt does not stop an earlier worker. */
function dispatches(events: TeamEvent[], closed: TeamEvent | undefined, { reviewRoles, spans, now }: Source): Work[] {
  return events
    .filter((event) => event.type === 'task.dispatched')
    .map((event) => {
      const report = reportOf(events, event);
      const end = report ?? closed;
      const role = field(event, 'role');
      const round = Number(event.data['round']);
      const own = spansOf(spans, event, report);
      return {
        ...barOf(event, end, now),
        ticket: ticketNo(field(event, 'ticket')),
        kind: kindOf(reviewRoles, role, round),
        role,
        round,
        attempt: Number(event.data['attempt']),
        catalog: field(event, 'catalog') || null,
        agent: said(own, 'team.agent'),
        model: said(own, 'team.model'),
        verdict: report ? field(report, 'verdict') : null,
      };
    });
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
const totals = (work: Work[], fixRounds: number): Totals => ({
  workerMs: sum(work.map((w) => w.endMs - w.startMs)),
  fixRounds,
  attempts: work.length,
});

interface Run {
  summary: RunSummary;
  tickets: Ticket[];
  gates: Gate[];
}

/** `events` are one Run's, `started` its `run.started`. */
function toRun(path: string, started: TeamEvent, events: TeamEvent[], source: Source): Run {
  const { reviewRoles, now } = source;
  const { feature, runId } = started;
  const closed = events.find((event) => event.type === 'run.closed');
  const work = dispatches(events, closed, source);
  const tickets = ticketHistory(events, reviewRoles).map(({ no, round }) => {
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
    objective: field(started, 'objective').trim() || null,
    ...barOf(started, closed, now),
    ...totals(work, sum(tickets.map((ticket) => ticket.fixRounds))),
    tickets: tickets.length,
  };
  return { summary, tickets, gates };
}

function runsOf({ path, reviewRoles, events }: Project, spans: StoredSpan[], now: number): Run[] {
  const source = { reviewRoles, spans: spans.filter((span) => projectOf(span) === path), now };
  return events
    .filter((event) => event.type === 'run.started')
    .map((started) => {
      const own = [...untilClosed(events.filter((event) => event.feature === started.feature && event.runId === started.runId))];
      return toRun(path, started, own, source);
    });
}

/** Summaries need no span. A project whose records cannot be read or folded is named, and hides no other. */
export function runList(
  paths: string[],
  read: (path: string) => Project,
  now: number,
): { runs: RunSummary[]; projects: ProjectTotals[]; failed: ProjectFailure[] } {
  const failed: ProjectFailure[] = [];
  const found = paths.flatMap((path) => {
    try {
      const runs = runsOf(read(path), [], now);
      return runs.length > 0 ? [{ path, runs }] : [];
    } catch (error) {
      failed.push({ project: path, error: String(error) });
      return [];
    }
  });
  return {
    failed,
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
      };
    }),
  };
}

/** null when the project has no such Run. */
export function runDetail(project: Project, key: RunKey, spans: StoredSpan[], now: number): RunDetail | null {
  const run = runsOf(project, spans, now).find(({ summary }) => summary.feature === key.feature && summary.runId === key.runId);
  return run ? { run: run.summary, tickets: run.tickets, gates: run.gates } : null;
}
