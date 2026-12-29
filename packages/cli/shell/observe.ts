// What a command tells telemetry: its facts, what it says on stderr, and what it recorded.
import type { ProjectConfig } from '../domain/config.ts';
import { field, type TeamEvent } from '../domain/events.ts';
import { dispatchedType, ticketNo } from '../domain/state.ts';
import type { Facts, Sessions, Severity } from '../ports/telemetry.ts';
import type { Deps } from './deps.ts';

const oneLine = (text: string): string => text.replaceAll(/\s+/g, ' ').trim();

type Complaint = {
  readonly message: string;
  readonly fix?: string;
  /** The policy that warned or refused. */
  readonly policy?: string;
  /** `warn` goes on; `error` is what the command could not do. */
  readonly severity?: Severity;
};

/** The one way to stderr: `team: <message>`, its fix, and the same as a log record. */
export function complain(deps: Deps, { message, fix, policy, severity = 'error' }: Complaint): void {
  const prefix = severity === 'warn' && policy ? `warning [${policy}] ` : '';
  deps.io.err(`team: ${prefix}${message}\n${fix === undefined ? '' : `  fix: ${fix}\n`}`);
  const [body, ownFix] = message.split('\n  fix: ');
  const how = fix ?? ownFix;
  deps.telemetry.log(severity, oneLine(body), { ...(policy && { 'team.policy_ids': [policy] }), ...(how && { 'team.fix': oneLine(how) }) });
}

/** A refusal, by a policy or by the command itself. Returns the exit code. */
export function refused(deps: Deps, message: string, fix: string, policy?: string): number {
  deps.telemetry.set({ 'team.refusal': message, ...(policy && { 'team.policy_ids': [policy] }) });
  deps.telemetry.count('team.refusals', policy ? { 'team.policy_ids': [policy] } : {});
  complain(deps, { message, fix, policy });
  return 1;
}

/** The facts the command line gives, known before anything is recorded, so a refusal carries them too. */
export function inputFacts(input: unknown): Facts {
  const { ticket, role, round, attempt, verdict } = input as Record<string, unknown>;
  return {
    ...(typeof ticket === 'string' && { 'team.ticket': ticketNo(ticket) }),
    ...(typeof role === 'string' && { 'team.role': role }),
    ...(typeof round === 'number' && { 'team.round': round }),
    ...(typeof attempt === 'number' && { 'team.attempt': attempt }),
    ...(typeof verdict === 'string' && { 'team.verdict': verdict }),
  };
}

/** The facts of the Task a `task.dispatched` or `report.submitted` event is about. */
function taskFacts(dispatched: TeamEvent, config: ProjectConfig): Facts {
  const { round, attempt } = dispatched.data;
  const catalog = field(dispatched, 'catalog');
  const entry = Object.hasOwn(config.catalog, catalog) ? config.catalog[catalog] : undefined;
  return {
    'team.ticket': field(dispatched, 'ticket'),
    'team.role': field(dispatched, 'role'),
    ...(typeof round === 'number' && { 'team.round': round }),
    ...(typeof attempt === 'number' && { 'team.attempt': attempt }),
    'team.catalog': catalog,
    ...(entry && { 'team.agent': entry.agent }),
    ...(entry?.model && { 'team.model': entry.model }),
    'team.task_id': field(dispatched, 'orca_task_id'),
    'team.dispatch_id': field(dispatched, 'dispatch_id'),
  };
}

const reportType = 'report.submitted';

/**
 * The worker's session, of its Task's agent. A process may have inherited another agent's variable, so a known agent
 * takes only its own; without one (the alias left the config) the session present names the agent.
 */
function sessionFacts(sessions: Sessions, agent: Facts['team.agent'] | undefined): Facts {
  const known = Object.entries(sessions).find(([name]) => agent === undefined || name === agent);
  return known ? { 'team.agent': known[0], 'team.session_id': known[1] } : {};
}

type Appended = {
  readonly recorded: readonly TeamEvent[];
  readonly existing: readonly TeamEvent[];
  /** The feature's events from before the append. */
  readonly events: readonly TeamEvent[];
};

const dispatchOf = (events: readonly TeamEvent[], taskId: string): TeamEvent | undefined =>
  events.find((event) => event.type === dispatchedType && field(event, 'orca_task_id') === taskId);

function countDispatch(deps: Deps, event: TeamEvent): void {
  const { role, round, attempt } = event.data;
  deps.telemetry.count('team.dispatches');
  if (Number(attempt) > 1) {
    deps.telemetry.count('team.attempts');
  }
  // The builder's first Task of a later round opens a fix round.
  if (role === 'builder' && Number(round) > 1 && Number(attempt) === 1) {
    deps.telemetry.count('team.fix_rounds');
  }
}

/** Facts, links and counters from what a command appended. An event found recorded is not counted again. */
export function observe(deps: Deps, config: ProjectConfig, { recorded, existing, events }: Appended): void {
  const all = [...events, ...recorded];
  // `init` has a Run only once it recorded one.
  const runId = [...recorded, ...existing].map((event) => event.runId).find((id) => id !== '-');
  if (runId !== undefined) {
    deps.telemetry.set({ 'team.run_id': runId });
  }
  for (const event of [...recorded, ...existing]) {
    const dispatched = dispatchOf(all, field(event, 'orca_task_id'));
    if (dispatched && (event.type === dispatchedType || event.type === reportType)) {
      const facts = taskFacts(dispatched, config);
      // Only `team submit` runs in the worker's session.
      deps.telemetry.set(event.type === reportType ? { ...facts, ...sessionFacts(deps.sessions, facts['team.agent']) } : facts);
    }
    if (dispatched?.traceId && event.type === reportType) {
      deps.telemetry.link(dispatched.traceId);
    }
  }
  for (const event of recorded) {
    if (event.type === dispatchedType) {
      countDispatch(deps, event);
    } else if (event.type === reportType) {
      deps.telemetry.count('team.reports');
    } else if (event.type === 'policy.overridden') {
      const policy = field(event, 'policy');
      deps.telemetry.count('team.overrides', { 'team.policy_ids': [policy] });
      deps.telemetry.log('warn', `override ${policy}: ${field(event, 'because')}`, { 'team.policy_ids': [policy] });
    }
  }
}
