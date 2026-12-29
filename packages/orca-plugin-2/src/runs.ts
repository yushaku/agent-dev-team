// Turns the CLI's command spans into Runs, Tickets and dispatch bars. The span and attribute names are
// packages/telemetry's contract (its README); a refused or failed command (status error) changed nothing.
import type { Span } from './telemetry/index.ts';
import type { Bar, Dispatch, Gate, ProjectTotals, RunDetail, RunKey, RunSummary, Ticket, Totals, Usage, UsageTotal } from './protocol.ts';

const TICKET = 'team.ticket';
const ROUND = 'team.round';
const ATTEMPT = 'team.attempt';

/** A session's usage; undefined when unknown. */
export type UsageOf = (sessionId: string, agent: string | null) => Usage | undefined;

/** A dispatch and the session it ran in, which keeps one session from being counted twice. */
type Work = Dispatch & { ticket: string; sessionId: string | null };

const text = (span: Span, name: string): string | null => {
  const value = span.attributes[name];
  return typeof value === 'string' ? value : null;
};
const num = (span: Span, name: string): number => Number(span.attributes[name] ?? 1);
const ms = (ns: bigint): number => Number(ns / 1_000_000n);
const workKey = (span: Span): string => JSON.stringify([text(span, TICKET), text(span, 'team.role'), num(span, ROUND), num(span, ATTEMPT)]);

/** The session is known at dispatch, or learnt later: on a span event or on the submit. */
function sessionOf(spans: (Span | undefined)[]): string | null {
  for (const span of spans) {
    const found =
      span !== undefined && [span.attributes, ...span.events.map((event) => event.attributes)].find((a) => typeof a['team.session_id'] === 'string');
    if (found) {
      return found['team.session_id'] as string;
    }
  }
  return null;
}

const kindOf = (role: string, round: number): Dispatch['kind'] => {
  if (role.includes('review')) {
    return 'review';
  }
  return round > 1 ? 'fix' : 'build';
};

/** Until the report; without one, until a later attempt replaced it or the Run closed, else still running. */
function barOf(start: Span, end: number | undefined, now: number): Bar {
  return { startMs: ms(start.startNs), endMs: end ?? now, running: end === undefined };
}

function dispatches(spans: Span[], closedMs: number | undefined, usageOf: UsageOf, now: number): Work[] {
  const sent = spans.filter((span) => span.name === 'team dispatch' && text(span, TICKET) !== null);
  const reports = new Map<string, Span>();
  for (const span of spans.filter((s) => s.name === 'team submit')) {
    // Submitting again only wakes the Orchestrator: the first one is the report.
    if (!reports.has(workKey(span))) {
      reports.set(workKey(span), span);
    }
  }
  return sent.map((span) => {
    const report = reports.get(workKey(span));
    const role = text(span, 'team.role') ?? '';
    const round = num(span, ROUND);
    const attempt = num(span, ATTEMPT);
    const replaced = sent.find(
      (other) =>
        text(other, TICKET) === text(span, TICKET) && text(other, 'team.role') === role && num(other, ROUND) === round && num(other, ATTEMPT) > attempt,
    );
    const agent = text(span, 'team.agent');
    const sessionId = sessionOf([span, report]);
    const replacedMs = replaced ? ms(replaced.startNs) : closedMs;
    return {
      ...barOf(span, report ? ms(report.endNs) : replacedMs, now),
      ticket: text(span, TICKET) ?? '',
      sessionId,
      kind: kindOf(role, round),
      role,
      round,
      attempt,
      catalog: text(span, 'team.catalog'),
      agent,
      model: text(span, 'team.model'),
      verdict: report ? text(report, 'team.verdict') : null,
      usage: (sessionId === null ? undefined : usageOf(sessionId, agent)) ?? null,
    };
  });
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
const known = (values: (number | null | undefined)[]): number | null => {
  const found = values.filter((value) => typeof value === 'number');
  return found.length ? sum(found) : null;
};

function usageTotal(work: Work[]): UsageTotal {
  const sessions = [...new Map(work.map((w, index) => [w.sessionId ?? index, w.usage])).values()];
  return {
    tokens: known(sessions.map((usage) => usage?.tokens)),
    costUsd: known(sessions.map((usage) => usage?.costUsd)),
    unknown: sessions.filter((usage) => (usage?.costUsd ?? null) === null).length,
  };
}

function totals(work: Work[]): Totals {
  const tickets = new Map<string, number>();
  for (const w of work.filter((x) => x.kind !== 'review')) {
    tickets.set(w.ticket, Math.max(tickets.get(w.ticket) ?? 0, w.round - 1));
  }
  return {
    workerMs: sum(work.map((w) => w.endMs - w.startMs)),
    fixRounds: sum([...tickets.values()]),
    attempts: work.length,
    usage: usageTotal(work),
  };
}

/** Each opening waits for the next answer; the CLI records no gate name on a span. */
function gates(spans: Span[], closedMs: number | undefined, now: number): Gate[] {
  const answers = spans.filter((span) => span.name === 'team gate resolve');
  return spans
    .filter((span) => span.name === 'team gate open')
    .map((open) => {
      const answer = answers.findIndex((span) => span.startNs >= open.startNs);
      const resolved = (answer === -1 ? [] : answers.splice(answer, 1)).at(0);
      return { ticket: text(open, TICKET), ...barOf(open, resolved ? ms(resolved.endNs) : closedMs, now) };
    });
}

interface Run {
  summary: RunSummary;
  work: Work[];
  gates: Gate[];
}

function toRun(key: RunKey, first: Span, spans: Span[], usageOf: UsageOf, now: number): Run {
  const closed = spans.find((span) => span.name === 'team close');
  const closedMs = closed ? ms(closed.endNs) : undefined;
  const work = dispatches(spans, closedMs, usageOf, now);
  return {
    summary: { ...key, ...barOf(first, closedMs, now), ...totals(work), tickets: new Set(work.map((w) => w.ticket)).size },
    work,
    gates: gates(spans, closedMs, now),
  };
}

/** `spans` by start, as the store reads them. */
function runsOf(spans: Span[], usageOf: UsageOf, now: number): Run[] {
  const grouped = new Map<string, { key: RunKey; first: Span; spans: Span[] }>();
  for (const span of spans) {
    const project = text(span, 'team.project');
    const feature = text(span, 'team.feature');
    const runId = text(span, 'team.run_id');
    if (project === null || feature === null || runId === null || span.status.code === 'error') {
      continue;
    }
    const id = JSON.stringify([project, feature, runId]);
    const run = grouped.get(id) ?? { key: { project, feature, runId }, first: span, spans: [] };
    run.spans.push(span);
    grouped.set(id, run);
  }
  return [...grouped.values()].map((run) => toRun(run.key, run.first, run.spans, usageOf, now));
}

export function runList(spans: Span[], usageOf: UsageOf, now: number): { runs: RunSummary[]; projects: ProjectTotals[] } {
  const runs = runsOf(spans, usageOf, now);
  const projects = [...new Set(runs.map((run) => run.summary.project))].map((project) => {
    const own = runs.filter((run) => run.summary.project === project);
    const each = own.map((run) => run.summary);
    return {
      project,
      runs: own.length,
      workerMs: sum(each.map((run) => run.workerMs)),
      // Ticket numbers repeat from Run to Run, so fix rounds add up per Run.
      fixRounds: sum(each.map((run) => run.fixRounds)),
      attempts: sum(each.map((run) => run.attempts)),
      usage: usageTotal(own.flatMap((run) => run.work)),
    };
  });
  return {
    runs: runs
      .map((run) => run.summary)
      .sort((a, b) => b.startMs - a.startMs)
      .slice(0, 100),
    projects,
  };
}

/** `spans` are one Run's; null when they hold none. */
export function runDetail(spans: Span[], usageOf: UsageOf, now: number): RunDetail | null {
  const run = runsOf(spans, usageOf, now).at(0);
  if (!run) {
    return null;
  }
  const tickets: Ticket[] = [...new Set(run.work.map((w) => w.ticket))]
    .sort((a, b) => a.localeCompare(b))
    .map((ticket) => {
      const work = run.work.filter((w) => w.ticket === ticket);
      return { ticket, ...totals(work), dispatches: work.map(({ ticket: _ticket, sessionId: _session, ...dispatch }) => dispatch) };
    });
  return { run: run.summary, tickets, gates: run.gates };
}
