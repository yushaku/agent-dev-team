// Domain events: the only record `team` owns. Rows are appended, never changed.
// A new shape of an event bumps its `v` and adds an upcaster in upcast.ts.
export const eventTypes = [
  'run.started',
  'tickets.planned',
  'gate.opened',
  'gate.resolved',
  'task.dispatched',
  'report.submitted',
  'ticket.integrated',
  'tracker.synced',
  'policy.overridden',
  'retro.finding',
  'feedback.received',
  'feedback.triaged',
  'run.closed',
] as const;
export type EventType = (typeof eventTypes)[number];

export type Actor = 'orchestrator' | 'worker' | 'po';

/** An event a use case asks to record; the store adds `seq` and `at`. */
export type NewEvent = {
  readonly type: EventType;
  readonly v: number;
  readonly feature: string;
  readonly runId: string;
  readonly actor: Actor;
  readonly data: Readonly<Record<string, unknown>>;
  /** The step this event records, e.g. `task:<feature>:<ticket>:<role>:<round>:<attempt>`; recording it again returns the first row. */
  readonly idemKey?: string;
  readonly traceId?: string;
};

export type TeamEvent = NewEvent & { readonly seq: number; readonly at: string };

/** A string field of `data`, '' when absent. */
export const field = (event: NewEvent, key: string): string => {
  const value = event.data[key];
  return typeof value === 'string' ? value : '';
};
