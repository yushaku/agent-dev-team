import type { TeamEvent } from '../domain/events.ts';

/** Team facts by attribute name (packages/telemetry/README.md). */
export type Facts = Readonly<Record<string, string | number | string[]>>;

export type Severity = 'warn' | 'error';

/** The provider session ids of the process, by agent: a worker's usage is found by its. */
export type Sessions = Readonly<Partial<Record<'claude' | 'codex', string>>>;

/**
 * Observation only: nothing `team` decides reads it back, and a failing write never fails a command.
 * One command is one trace; what is added inside `command` is written when it ends.
 */
export interface Telemetry {
  /**
   * The root span `team <name>`; a throw or an exit code other than 0 is its error status.
   * It starts now, or at `since` (a `performance.now()` reading) for work done before the name was known.
   */
  command(name: string, work: () => Promise<number>, since?: number): Promise<number>;
  /** A child span of the command for one call out of the process, a promise or not; a throw or a rejection is its error. */
  effect<T>(name: string, work: () => T): T;
  /** Facts of the command, put on everything it writes; a list is added to, anything else replaced. */
  set(facts: Facts): void;
  log(severity: Severity, body: string, facts?: Facts): void;
  count(name: string, facts?: Facts): void;
  /** Links the command's span to the command that had `traceId`. */
  link(traceId: string): void;
  /** The command's trace ('' when none), stored on each event so a row leads to its trace. */
  traceId(): string;
  /**
   * Writes each event of a project's store that is not in telemetry yet, at once; `after` gives those above a seq.
   * `reviewRoles` is asked only when there is something to send; what it answers goes on each record.
   * Never throws: what is not written now is written by a later command.
   */
  export(project: string, after: (seq: number) => readonly TeamEvent[], reviewRoles: () => readonly string[] | undefined): void;
}
