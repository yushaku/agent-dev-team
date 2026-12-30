// The required fields of `data` for each event type: the document shape `team` checks before recording.
// Optional fields (tier, fallback, retry_reason, a report's commit) are not listed. docs/data.md has the full table.
import type { EventType, NewEvent } from './events.ts';

type Kind = 'string' | 'number' | 'boolean' | 'array' | 'object';

const required: Readonly<Record<EventType, Readonly<Record<string, Kind>>>> = {
  'run.started': { objective: 'string', branch: 'string', worktree: 'string', base: 'string' },
  'tickets.planned': { tickets: 'array' },
  'gate.opened': { gate: 'string', material: 'string' },
  'gate.resolved': { gate: 'string', answer: 'string', approved: 'boolean' },
  'task.dispatched': {
    ticket: 'string',
    role: 'string',
    round: 'number',
    attempt: 'number',
    orca_task_id: 'string',
    dispatch_id: 'string',
    catalog: 'string',
    workspace: 'string',
  },
  'report.submitted': { orca_task_id: 'string', verdict: 'string', report_path: 'string' },
  'ticket.integrated': { ticket: 'string', commit: 'string', head: 'string' },
  'tracker.synced': { op: 'string' },
  'policy.overridden': { policy: 'string', because: 'string', command: 'string' },
  'retro.finding': { scope: 'string', key: 'string', problem: 'string', evidence: 'string', proposal: 'string' },
  'feedback.received': { key: 'string', problem: 'string', evidence: 'string', proposal: 'string', source: 'object' },
  'feedback.triaged': { key: 'string' },
  'run.closed': { merged: 'boolean', branch: 'string', commit: 'string', worktree_removed: 'boolean' },
};

const kindOf = (value: unknown): Kind | 'other' => {
  if (Array.isArray(value)) {
    return 'array';
  }
  if (typeof value === 'object' && value !== null) {
    return 'object';
  }
  const kind = typeof value;
  return kind === 'string' || kind === 'number' || kind === 'boolean' ? kind : 'other';
};

/** What the kinds of the top-level fields cannot say. */
const rules: Partial<Record<EventType, (data: NewEvent['data']) => string[]>> = {
  'feedback.received': ({ source }) =>
    ['project', 'feature', 'run_id']
      .filter((name) => typeof (source as Record<string, unknown> | undefined)?.[name] !== 'string')
      .map((name) => `source.${name}: string`),
  'feedback.triaged': ({ feature, because }) => {
    const given = [feature, because].filter((value) => value !== undefined);
    return given.length === 1 && typeof given[0] === 'string' ? [] : ['exactly one of feature, because: string'];
  },
};

/** `field: expected kind` for each required field that is missing or of another kind; empty when the event is well formed. */
function shapeErrors(event: NewEvent): string[] {
  const missing = Object.entries(required[event.type])
    .filter(([name, kind]) => kindOf(event.data[name]) !== kind)
    .map(([name, kind]) => `${name}: ${kind}`);
  return [...missing, ...(rules[event.type]?.(event.data) ?? [])];
}

/** A malformed event is a bug in `team`, not the caller's mistake: fail before anything is recorded. */
export function assertShape(events: readonly NewEvent[]): void {
  const malformed = events.flatMap((event) => shapeErrors(event).map((error) => `${event.type} ${error}`));
  if (malformed.length > 0) {
    throw new Error(`event shape: ${malformed.join(', ')}`);
  }
}
