// `team tracker pending`: a query. Each tracker write the Run owes, as the MCP call to make and the command that records it.
import type { Snapshot } from '../domain/snapshot.ts';
import { type AgentTime, type TrackerOp, trackerOps } from '../domain/tracker.ts';

export type PendingOp = Pick<TrackerOp, 'ticket' | 'tool' | 'args' | 'agentTime'> & { readonly op: string; readonly done: string };

/** `feature`: the caller named it, so the `done` commands do too. */
export const trackerPending =
  (feature?: string) =>
  ({ state, config, mainCheckout }: Snapshot): readonly PendingOp[] =>
    trackerOps(state, config.tracker, mainCheckout).map(({ id, ticket, tool, args, takes, agentTime }) => {
      const named = feature === undefined ? '' : ` --feature ${feature}`;
      const given = takes ? ` ${placeholder(takes, tool)}` : '';
      return { op: id, ticket, tool, args, ...(agentTime && { agentTime }), done: `team tracker done ${id}${named}${given}` };
    });

const placeholder = (takes: 'task' | 'hours', tool: string): string =>
  takes === 'task' ? `--task <the id ${tool} returned>` : '--hours <the hours the PO chose>';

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
