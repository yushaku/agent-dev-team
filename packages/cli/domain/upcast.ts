// Reads events written by any earlier CLI version.
import type { EventType, TeamEvent } from './events.ts';

type Upcaster = (event: TeamEvent) => TeamEvent;

/** By type, then by the version it upgrades from: v1 → v2 sits at [type][1]. */
const upcasters: Partial<Record<EventType, Readonly<Record<number, Upcaster | undefined>>>> = {};

/** The event in the current shape of its type. */
export function upcast(event: TeamEvent): TeamEvent {
  let current = event;
  let step = upcasters[current.type]?.[current.v];
  while (step) {
    current = step(current);
    step = upcasters[current.type]?.[current.v];
  }
  return current;
}
