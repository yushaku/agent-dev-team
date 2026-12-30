// `team tracker pending`: a query. Each tracker write the Run owes, as the MCP call to make and the command that records it.
import type { Snapshot } from '../domain/snapshot.ts';
import { type AgentTime, doneCommand, type TrackerOp, trackerOps } from '../domain/tracker.ts';

export type PendingOp = Pick<TrackerOp, 'ticket' | 'tool' | 'args' | 'agentTime'> & { readonly op: string; readonly done: string };

/** `feature`: the caller named it, so the `done` commands do too. */
export const trackerPending =
  (feature?: string) =>
  ({ state, config, mainCheckout }: Snapshot): readonly PendingOp[] =>
    trackerOps(state, config.tracker, mainCheckout).map((found) => {
      const { id, ticket, tool, args, agentTime } = found;
      return { op: id, ticket, tool, args, ...(agentTime && { agentTime }), done: doneCommand(found, {}, feature) };
    });

function timeLine({ hours, split, skipped }: AgentTime): string {
  const steps = split.map((step) => `${step.role} r${String(step.round)} ${String(step.hours)}`).join(', ');
  const left = skipped > 0 ? `; ${String(skipped)} dispatch${skipped > 1 ? 'es' : ''} without a report not counted` : '';
  return `  agent time ${String(hours)} h${steps && `: ${steps}`}${left}\n`;
}

export const pendingLines = (ops: readonly PendingOp[]): string =>
  ops.length > 0
    ? ops
        .map(({ op, tool, args, agentTime, done }) => `${op}\n${agentTime ? timeLine(agentTime) : ''}  ${tool} ${JSON.stringify(args)}\n  then: ${done}\n`)
        .join('')
    : 'no tracker op is pending\n';
