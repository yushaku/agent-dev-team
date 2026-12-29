// What a command tells telemetry: its facts, what it says on stderr, and what it recorded.
import { field, type TeamEvent } from '../domain/events.ts';
import type { Warning } from '../domain/plan.ts';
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

/** The facts of the Task a `task.dispatched` event records: what it was launched with, whatever the catalog says now. */
function taskFacts(dispatched: TeamEvent): Facts {
  const { round, attempt } = dispatched.data;
  const agent = field(dispatched, 'agent');
  const model = field(dispatched, 'model');
  return {
    'team.ticket': field(dispatched, 'ticket'),
    'team.role': field(dispatched, 'role'),
    ...(typeof round === 'number' && { 'team.round': round }),
    ...(typeof attempt === 'number' && { 'team.attempt': attempt }),
    'team.catalog': field(dispatched, 'catalog'),
    ...(agent && { 'team.agent': agent }),
    ...(model && { 'team.model': model }),
    'team.task_id': field(dispatched, 'orca_task_id'),
    'team.dispatch_id': field(dispatched, 'dispatch_id'),
  };
}

const reportType = 'report.submitted';

/**
 * The worker's session, of its Task's agent. A process may have inherited another agent's variable, so a known agent
 * takes only its own; without one (no Task, or one an older `team` dispatched) only a single session names the agent.
 */
function sessionFacts(sessions: Sessions, agent: string): Facts {
  const mine = Object.entries(sessions).filter(([name]) => !agent || name === agent);
  return mine.length === 1 ? { 'team.agent': mine[0][0], 'team.session_id': mine[0][1] } : {};
}

/** What a worker's own command knows of itself: its Task when found, its session, and the link to its dispatch. */
export function observeWorker(deps: Deps, dispatched: TeamEvent | undefined): void {
  if (dispatched) {
    deps.telemetry.set({ ...taskFacts(dispatched), 'team.run_id': dispatched.runId });
  }
  deps.telemetry.set(sessionFacts(deps.sessions, dispatched ? field(dispatched, 'agent') : ''));
  if (dispatched?.traceId) {
    deps.telemetry.link(dispatched.traceId);
  }
}

type Rejection = {
  readonly name: string;
  readonly diagnostics: string;
  readonly code: number;
  /** When the command line was taken up, as `performance.now()` gave it. */
  readonly since: number;
};

/** A command line the parser rejected never reached a handler: it is still one failed command. */
export async function rejected(deps: Deps, { name, diagnostics, code, since }: Rejection): Promise<void> {
  const report = (): Promise<number> => {
    if (name === 'submit') {
      observeWorker(deps, undefined);
    }
    deps.telemetry.log('error', oneLine(diagnostics));
    return Promise.resolve(code);
  };
  await deps.telemetry.command(name, report, since);
}

type Appended = {
  readonly recorded: readonly TeamEvent[];
  readonly existing: readonly TeamEvent[];
  /** The policies that warned, the overridden ones too. */
  readonly warnings: readonly Warning[];
};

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
export function observe(deps: Deps, { recorded, existing, warnings }: Appended): void {
  // `init` has a Run only once it recorded one.
  const runId = [...recorded, ...existing].map((event) => event.runId).find((id) => id !== '-');
  if (runId !== undefined) {
    deps.telemetry.set({ 'team.run_id': runId });
  }
  for (const event of [...recorded, ...existing]) {
    if (event.type === dispatchedType) {
      deps.telemetry.set(taskFacts(event));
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
      const fix = warnings.find((warning) => warning.policy === policy)?.fix;
      deps.telemetry.log('warn', `override ${policy}: ${field(event, 'because')}`, {
        'team.policy_ids': [policy],
        ...(fix && { 'team.fix': oneLine(fix) }),
      });
    }
  }
}
