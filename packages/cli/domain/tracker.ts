// The tracker writes a Run owes: what its events call for, minus what is recorded as made. `team` never calls the tracker.
import type { TrackerConfig } from './config.ts';
import type { RunState } from './state.ts';

export type TrackerOp = {
  /** Deterministic: what `team tracker done` takes and `tracker.synced` records. */
  readonly id: string;
  readonly ticket: string;
  /** The Jizen MCP tool and its arguments. */
  readonly tool: 'create_task' | 'update_task';
  readonly args: Readonly<Record<string, string>>;
  /** The call makes a task, whose id `done` takes. */
  readonly makesTask?: true;
};

function createOp(ticket: string, projectId: string, file: string): TrackerOp {
  const args = { projectId, title: `<the title of ${file}>`, description: `<what ${file} says, as Markdown>` };
  return { id: `create:${ticket}`, ticket, tool: 'create_task', args, makesTask: true };
}

/** Planned ticket paths are relative to `mainCheckout`. */
export function trackerOps(state: RunState, tracker: TrackerConfig | undefined, mainCheckout: string): readonly TrackerOp[] {
  if (!tracker || state.closed) {
    return [];
  }
  return state.tickets.flatMap(({ no }): TrackerOp[] => {
    if (!Object.hasOwn(state.links, no)) {
      const path = state.paths[no];
      return tracker.createIn && path ? [createOp(no, tracker.createIn, path.startsWith('/') ? path : `${mainCheckout}/${path}`)] : [];
    }
    // Only the latest: Jizen would lose an earlier one at once.
    const started = Object.hasOwn(state.workspaces, no) ? 'in_progress' : undefined;
    const status = Object.hasOwn(state.integrations, no) ? 'awaiting_review' : started;
    const id = `status:${no}:${status ?? ''}`;
    return status && !state.synced.includes(id) ? [{ id, ticket: no, tool: 'update_task', args: { taskId: state.links[no], status } }] : [];
  });
}
