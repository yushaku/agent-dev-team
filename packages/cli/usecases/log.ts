// `team log`: a query. Every event of the feature, oldest first, for a person or a script to read.
import type { TeamEvent } from '../domain/events.ts';
import type { Snapshot } from '../domain/snapshot.ts';

export const log = ({ events }: Snapshot): readonly TeamEvent[] => events;

/** One line per event: seq, time, type, actor, then its data. */
export const logLine = (event: TeamEvent): string =>
  [`#${String(event.seq)}`, event.at.slice(0, 19), event.type, event.actor, JSON.stringify(event.data)].join('  ');
