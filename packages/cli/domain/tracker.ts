// The tracker writes a Run owes: what its events call for, minus what is recorded as made. `team` never calls the tracker.
import type { TrackerConfig } from './config.ts';
import type { NewEvent, TeamEvent } from './events.ts';
import { changesRequested, type Integration, type RunState, type Submission } from './state.ts';
import { quoted } from './worker-spec.ts';

export type TrackerOp = {
  /** Deterministic: what `team tracker done` takes and `tracker.synced` records. */
  readonly id: string;
  readonly ticket: string;
  /** The Jizen MCP tool and its arguments. */
  readonly tool: 'create_task' | 'update_task' | 'add_task_comment' | 'log_work';
  readonly args: Readonly<Record<string, string>>;
  /** What `done` needs besides the id: the id of the task the call made, or the hours the PO chose for it. */
  readonly takes?: 'task' | 'hours';
  /** For the PO to choose the hours of a work log by. */
  readonly agentTime?: AgentTime;
};

export type AgentTime = {
  /** The total, rounded up to 0.25 h. */
  readonly hours: number;
  readonly split: readonly { readonly role: string; readonly round: number; readonly hours: number }[];
  /** Dispatches without a report: their time is not in `hours`. */
  readonly skipped: number;
};

function createOp(ticket: string, projectId: string, file: string): TrackerOp {
  const args = { projectId, title: `<the title of ${file}>`, description: `<what ${file} says, as Markdown>` };
  return { id: `create:${ticket}`, ticket, tool: 'create_task', args, takes: 'task' };
}

/** The report's path is local to the machine: it stays out. */
function commentOp(taskId: string, { seq, ticket, role, round, verdict, commit }: Submission): TrackerOp {
  const text = `${role} r${String(round)}: ${verdict}${commit && ` · commit ${commit.slice(0, 7)}`}`;
  return { id: `comment:${String(seq)}`, ticket, tool: 'add_task_comment', args: { taskId, text } };
}

/** The verdicts of a check the tracker is told of. */
const finalVerdicts = new Set(['pass', changesRequested]);

/** The `done` command of an op, complete: with what it takes, `given` or the placeholder to fill. */
export function doneCommand({ id, takes, tool }: TrackerOp, given: { readonly task?: string; readonly hours?: string } = {}, feature?: string): string {
  const named = feature === undefined ? '' : ` --feature ${quoted(feature)}`;
  const command = `team tracker done ${id}${named}`;
  if (takes === 'task') {
    return `${command} --task ${given.task === undefined ? `<the id ${tool} returned>` : quoted(given.task)}`;
  }
  return takes === 'hours' ? `${command} --hours ${given.hours ?? '<the hours the PO chose>'}` : command;
}

const hourMs = 3_600_000;

function agentTime({ work, unreported }: Integration): AgentTime {
  const total = (list: readonly Submission[]): number => list.reduce((sum, { ms }) => sum + ms, 0) / hourMs;
  const steps = Object.values(Object.groupBy(work, ({ role, round }) => `${role} ${String(round)}`)) as Submission[][];
  const split = steps.map((list) => ({ role: list[0].role, round: list[0].round, hours: Math.round(total(list) * 100) / 100 }));
  return { hours: Math.ceil(total(work) * 4) / 4, split, skipped: unreported };
}

/** `YYYY-MM-DD` where `team` runs. */
function localDate(at: string): string {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

function worklogOp(taskId: string, integration: Integration): TrackerOp {
  const { ticket, n, at } = integration;
  const args = { taskId, workDate: localDate(at), hours: '<the hours the PO chose>' };
  return { id: `worklog:${ticket}:${String(n)}`, ticket, tool: 'log_work', args, takes: 'hours', agentTime: agentTime(integration) };
}

/** An op can be owed again after a link change, so each recording of one is a step of its own. */
export function syncedEvent(
  { feature, runId }: RunState,
  events: readonly TeamEvent[],
  op: string,
  given: { readonly task_id?: string; readonly hours?: number } = {},
): NewEvent {
  const before = events.filter(({ type, data }) => type === 'tracker.synced' && data.op === op).length;
  const idemKey = `tracker:${feature}:${op}${before > 0 ? `:${String(before)}` : ''}`;
  return { type: 'tracker.synced', v: 1, feature, runId, actor: 'orchestrator', idemKey, data: { op, ...given } };
}

/** Planned ticket paths are relative to `mainCheckout`. */
export function trackerOps(state: RunState, tracker: TrackerConfig | undefined, mainCheckout: string): readonly TrackerOp[] {
  if (!tracker || state.closed) {
    return [];
  }
  // Not by the plan: a verdict given stays owed when a later plan drops its ticket.
  const comments = state.submissions
    .filter(({ ticket, role, verdict }) => Object.hasOwn(state.links, ticket) && state.checkRoles.includes(role) && finalVerdicts.has(verdict))
    .map((submission) => commentOp(state.links[submission.ticket], submission));
  const planned = state.tickets.flatMap(({ no }): TrackerOp[] => {
    if (!Object.hasOwn(state.links, no)) {
      const path = state.paths[no];
      return tracker.createIn && path ? [createOp(no, tracker.createIn, path.startsWith('/') ? path : `${mainCheckout}/${path}`)] : [];
    }
    const taskId = state.links[no];
    // Only the latest: Jizen would lose an earlier one at once.
    const started = Object.hasOwn(state.workspaces, no) ? 'in_progress' : undefined;
    const status = state.integrations.some(({ ticket }) => ticket === no) ? 'awaiting_review' : started;
    return status ? [{ id: `status:${no}:${status}`, ticket: no, tool: 'update_task', args: { taskId, status } }] : [];
  });
  // By ticket like a comment: the work was done, whatever the plan says now.
  const worklogs = state.integrations.filter(({ ticket }) => Object.hasOwn(state.links, ticket)).map((one) => worklogOp(state.links[one.ticket], one));
  return [...planned, ...comments, ...worklogs].filter(({ id }) => !state.synced.includes(id));
}
