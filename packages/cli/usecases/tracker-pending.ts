// `team tracker pending`: a query. Each tracker write the Run owes, as the MCP call to make and the command that records it.
import type { Snapshot } from '../domain/snapshot.ts';
import { type TrackerOp, trackerOps } from '../domain/tracker.ts';

export type PendingOp = Pick<TrackerOp, 'ticket' | 'tool' | 'args'> & { readonly op: string; readonly done: string };

/** `feature`: the caller named it, so the `done` commands do too. */
export const trackerPending =
  (feature?: string) =>
  ({ state, config, mainCheckout }: Snapshot): readonly PendingOp[] =>
    trackerOps(state, config.tracker, mainCheckout).map(({ id, ticket, tool, args, makesTask }) => {
      const named = feature === undefined ? '' : ` --feature ${feature}`;
      const task = makesTask ? ` --task <the id ${tool} returned>` : '';
      return { op: id, ticket, tool, args, done: `team tracker done ${id}${named}${task}` };
    });

export const pendingLines = (ops: readonly PendingOp[]): string =>
  ops.length > 0 ? ops.map(({ op, tool, args, done }) => `${op}\n  ${tool} ${JSON.stringify(args)}\n  then: ${done}\n`).join('') : 'no tracker op is pending\n';
