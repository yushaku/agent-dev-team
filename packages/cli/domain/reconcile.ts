// What the events say, checked against what Orca says now. Orca's answer is read on every call and never recorded.
import { field, type TeamEvent } from './events.ts';
import type { OrcaTask, OrcaView, OrcaWorker } from './snapshot.ts';
import { dispatchedType, type RunState, stageOf, ticketNo, type TicketState, type Waiting } from './state.ts';

const endedTasks = new Set<OrcaTask['status']>(['completed', 'failed', 'blocked']);
const endedWorkers = new Set(['succeeded', 'failed', 'stopped', 'abandoned']);

/**
 * How Orca says the Task ended, or undefined while it has not. A worker that died may leave its Task `ready`
 * to be started again, so its Dispatches count too: ended when the Task has some and every one has.
 */
function endOf(taskId: string, { tasks, workers }: OrcaView): { status: string; worker?: OrcaWorker } | undefined {
  const task = tasks.find(({ id }) => id === taskId);
  const own = workers.filter((worker) => worker.taskId === taskId);
  // Newest first, as Orca lists them.
  const worker = own.at(0);
  if (task && endedTasks.has(task.status)) {
    return { status: task.status, worker };
  }
  return worker && own.every(({ state }) => endedWorkers.has(state)) ? { status: worker.state, worker } : undefined;
}

function reconcileTicket(ticket: TicketState, events: readonly TeamEvent[], view: OrcaView): TicketState {
  const { taskOut, ...rest } = ticket;
  const end = taskOut && endOf(taskOut.id, view);
  if (!end) {
    return ticket;
  }
  const dispatched = events.findLast((event) => event.type === dispatchedType && field(event, 'orca_task_id') === taskOut.id);
  const dispatchId = end.worker?.dispatchId ?? (dispatched ? field(dispatched, 'dispatch_id') : '');
  return { ...rest, lost: { role: taskOut.role, status: end.status, dispatchId } };
}

/** The ticket and role of a Dispatch `team` recorded. */
function workerOf(events: readonly TeamEvent[], dispatchId: string): { ticket?: string; role?: string } {
  const event = events.findLast((known) => known.type === dispatchedType && field(known, 'dispatch_id') === dispatchId);
  return event ? { ticket: ticketNo(field(event, 'ticket')), role: field(event, 'role') } : {};
}

function waitingOf(events: readonly TeamEvent[], { workers, questions, prompts }: OrcaView): readonly Waiting[] {
  const asked = questions.map(({ id, dispatchId }): Waiting => ({ on: 'question', messageId: id, dispatchId, ...workerOf(events, dispatchId) }));
  const prompted = workers.flatMap(({ dispatchId, state, attention }): Waiting[] => {
    if (endedWorkers.has(state)) {
      return [];
    }
    const who = { dispatchId, ...workerOf(events, dispatchId) };
    // One item per open prompt; without its mail, one that names none.
    const open = prompts
      .filter((known) => known.dispatchId === dispatchId)
      .map(({ id, title, approvable }): Waiting => ({ on: 'approval', ...who, prompt: { id, title, approvable } }));
    const approvals: Waiting[] = open.length > 0 ? open : [{ on: 'approval', ...who }];
    return [...(attention.includes('approval') ? approvals : []), ...(attention.includes('input') ? [{ on: 'input' as const, ...who }] : [])];
  });
  return [...asked, ...prompted];
}

export function reconcile(state: RunState, events: readonly TeamEvent[], view: OrcaView): RunState {
  const tickets = state.tickets.map((ticket) => reconcileTicket(ticket, events, view));
  const { taskOut, ...rest } = state;
  const out = tickets.find((ticket) => ticket.taskOut);
  // Else the latest dispatch of a ticket a new plan dropped, unless it ended too.
  const dropped = taskOut && !endOf(taskOut.id, view) ? taskOut : undefined;
  const stillOut = out?.taskOut ? { ...out.taskOut, ticket: out.no } : dropped;
  const next = { ...rest, tickets, ...(stillOut && { taskOut: stillOut }), waiting: waitingOf(events, view) };
  return { ...next, stage: stageOf(next) };
}
