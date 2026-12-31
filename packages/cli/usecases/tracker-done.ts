// `team tracker done <op>`: records that the Orchestrator made the call of a pending op, so it is not listed again.
import { teamOf } from '../domain/command.ts';
import { plan, refuse } from '../domain/plan.ts';
import { doneCommand, syncedEvent, type TrackerOp, trackerOps } from '../domain/tracker.ts';
import type { UseCase } from '../domain/use-case.ts';

export type TrackerDoneInput = { readonly op: string; readonly task?: string; readonly hours?: number };

/** Jizen's log_work takes no finer hours; NaN, from a word, fails too. */
const loggable = (hours: number): boolean => hours > 0 && hours <= 24 && Math.round(hours * 100) / 100 === hours;

/** What is wrong with the flags given for the op. */
function flagError({ id, takes }: TrackerOp, { task, hours }: TrackerDoneInput): string | undefined {
  if (takes === 'task' && !task?.trim()) {
    return `${id} needs the id of the task it made`;
  }
  if (takes !== 'task' && task !== undefined) {
    return `${id} takes no --task`;
  }
  if (takes !== 'hours') {
    return hours === undefined ? undefined : `${id} takes no --hours`;
  }
  if (hours === undefined) {
    return `${id} needs the hours to log`;
  }
  return loggable(hours) ? undefined : `--hours ${String(hours)} is not in (0, 24] with at most 2 decimals`;
}

export const trackerDone: UseCase<TrackerDoneInput> = {
  name: 'tracker done',
  takesClosedRun: true,
  policies: [],
  decide: ({ state, events, config, mainCheckout }, input) => {
    const { op, task, hours } = input;
    const ops = trackerOps(state, config.tracker, mainCheckout);
    const found = ops.find(({ id }) => id === op);
    if (!found) {
      const pending = ops.map(({ id }) => id).join(', ');
      return refuse(`${op} is not pending`, pending ? `pending: ${pending}` : `nothing is pending: ${teamOf(state.feature)('tracker pending')}`);
    }
    const wrong = flagError(found, input);
    if (wrong) {
      // The fix keeps what was right in the command, and names the Run: the default one may owe the same op id.
      const kept = { ...(task?.trim() && { task }), ...(hours !== undefined && loggable(hours) && { hours: String(hours) }) };
      return refuse(wrong, doneCommand(state.feature, found, kept));
    }
    return plan([syncedEvent(state, events, op, { ...(task && { task_id: task }), ...(hours !== undefined && { hours }) })]);
  },
};
