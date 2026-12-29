// Turns each project's Run events into Runs, Tickets and dispatch bars. Run facts are the events, read with the
// CLI's own domain; spans (packages/telemetry's contract, its README) only add who ran a dispatch and in which session.
import { checkRoles, reviewedRole, type ProjectConfig } from 'team-cli/domain/config';
import { field, type TeamEvent } from 'team-cli/domain/events';
import { fold, ticketNo } from 'team-cli/domain/state';
import type { Span } from 'telemetry';
import type { Bar, Dispatch, Gate, ProjectTotals, RunDetail, RunKey, RunSummary, Ticket, Totals, Usage, UsageTotal } from './protocol.ts';

/** A session's usage; undefined when unknown. */
export type UsageOf = (sessionId: string, agent: string | null) => Usage | undefined;

/** A checkout the telemetry store names, with what its `.team/` holds. */
export interface Project {
  path: string;
  config: ProjectConfig;
  events: TeamEvent[];
}

type StoredSpan = Span & { resource?: Span['attributes'] };

/** A dispatch and the session it ran in, which keeps one session from being counted twice. */
type Work = Dispatch & { ticket: string; sessionId: string | null };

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

interface Source {
  config: ProjectConfig;
  spans: Span[];
  usageOf: UsageOf;
  now: number;
}

/** Each runs until its own report or the Run's close: a later attempt does not stop an earlier worker. */
function dispatches(events: TeamEvent[], closed: TeamEvent | undefined, { config, spans, usageOf, now }: Source): Work[] {
  return events
    .filter((event) => event.type === 'task.dispatched')
    .map((event) => {
      const report = events.find((other) => other.type === 'report.submitted' && field(other, 'orca_task_id') === field(event, 'orca_task_id'));
      const own = spansOf(spans, event, report);
      const role = field(event, 'role');
      const round = Number(event.data['round']);
      const agent = said(own, 'team.agent');
      const sessionId = said(own, 'team.session_id');
      return {
        ...barOf(event, report ?? closed, now),
        ticket: ticketNo(field(event, 'ticket')),
        sessionId,
        kind: kindOf(config, role, round),
        role,
        round,
        attempt: Number(event.data['attempt']),
        catalog: field(event, 'catalog') || null,
        agent,
        model: said(own, 'team.model'),
        verdict: report ? field(report, 'verdict') : null,
        usage: (sessionId === null ? undefined : usageOf(sessionId, agent)) ?? null,
      };
    });
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
const known = (values: (number | null | undefined)[]): number | null => {
  const found = values.filter((value) => typeof value === 'number');
  return found.length ? sum(found) : null;
};

/** A session two dispatches ran in is added once; every dispatch without its usage counts as unknown. */
function usageTotal(work: Work[]): UsageTotal {
  const sessions = [...new Map(work.map((w, index) => [w.sessionId ?? index, w.usage])).values()];
  return {
    tokens: known(sessions.map((usage) => usage?.tokens)),
    costUsd: known(sessions.map((usage) => usage?.costUsd)),
    unknown: work.filter((w) => (w.usage?.costUsd ?? null) === null).length,
  };
}

const totals = (work: Work[], fixRounds: number): Totals => ({
  workerMs: sum(work.map((w) => w.endMs - w.startMs)),
  fixRounds,
  attempts: work.length,
  usage: usageTotal(work),
});

/** By gate name: each opening waits for that gate's own answer, else for the Run to close. */
function gates(events: TeamEvent[], closed: TeamEvent | undefined, now: number): Gate[] {
  const open = new Map<string, TeamEvent>();
  const answered: Gate[] = [];
  for (const event of events) {
    const gate = field(event, 'gate');
    const opened = open.get(gate);
    if (event.type === 'gate.opened' && !opened) {
      open.set(gate, event);
    } else if (event.type === 'gate.resolved' && opened) {
      answered.push({ gate, ...barOf(opened, event, now) });
      open.delete(gate);
    }
  }
  const waiting = [...open].map(([gate, opened]) => ({ gate, ...barOf(opened, closed, now) }));
  return [...answered, ...waiting].sort((a, b) => a.startMs - b.startMs);
}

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
  const state = fold(feature, events, checkRoles(config));
  const closed = events.find((event) => event.type === 'run.closed');
  const work = dispatches(events, closed, source);
  const tickets = [...new Set(work.map((w) => w.ticket))]
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((ticket) => {
      const own = work.filter((w) => w.ticket === ticket);
      // A ticket a later plan dropped is no longer in the state; its dispatches still say its rounds.
      const round = state.tickets.find(({ no }) => no === ticket)?.round ?? Math.max(...own.map((w) => w.round));
      return {
        ticket,
        ...totals(own, round - 1),
        dispatches: own.map(({ ticket: _ticket, sessionId: _session, ...dispatch }) => dispatch),
      };
    });
  const summary = {
    project: path,
    feature,
    runId,
    ...barOf(started, closed, now),
    ...totals(work, sum(tickets.map((ticket) => ticket.fixRounds))),
    tickets: tickets.length,
  };
  return { summary, work, tickets, gates: gates(events, closed, now) };
}

function runsOf({ path, config, events }: Project, spans: StoredSpan[], usageOf: UsageOf, now: number): Run[] {
  const source = { config, spans: spans.filter((span) => projectOf(span) === path), usageOf, now };
  return events
    .filter((event) => event.type === 'run.started')
    .map((started) => {
      const own = events.filter((event) => event.feature === started.feature && event.runId === started.runId);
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
