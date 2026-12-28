// The gate records of run.json, checked before they are used or written back.
import { array, object, string } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import type { State } from './store.ts';

const fields = ['name', 'id', 'task', 'material', 'status'] as const;
export type Gate = Record<string, unknown> & Record<(typeof fields)[number], string>;

const isGate = (value: unknown): value is Gate => {
  const gate = object(value);
  return fields.every((k) => typeof gate[k] === 'string') && (gate.status === 'open' || gate.status === 'resolved');
};

/** No `gates` field is an empty list; anything but a list of gate records is refused. */
export function gateRecords(state: State): Gate[] {
  const gates = state.gates === undefined ? [] : state.gates;
  if (!Array.isArray(gates) || !gates.every((g) => isGate(g))) {
    throw new Refusal(`run.json: gates is not a list of gate records (${fields.join(', ')}; status open|resolved); fix the file, nothing was changed`);
  }
  return gates;
}

/** Tasks team created only to carry a gate opened before any worker Task; never in `tasks`. */
export function planningTasks(state: State): string[] {
  if (state.planning === undefined) {
    return [];
  }
  const ids = array(string)(state.planning);
  if (!ids) {
    throw new Refusal('run.json: planning is not a list of Task ids; fix the file, nothing was changed');
  }
  return ids;
}
