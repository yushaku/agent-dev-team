import { array, boolean, fields, number, string, type Reader } from './json.ts';

function entity<S extends Record<string, Reader<unknown>>>(shape: S) {
  const read = fields(shape);
  return (value: unknown) => {
    const result = read(value);
    const id = typeof value === 'object' && value !== null && 'id' in value ? string(value.id) : undefined;
    return result && id ? { ...result, id } : undefined;
  };
}
const run = entity({ status: string, objective: string, created_at: string, coordinator_handle: string });
const task = fields({ id: string, title: string, task_title: string, spec: string, status: string, created_at: string, completed_at: string });
const gate = fields({ id: string, task_id: string, question: string, resolution: string, status: string, created_at: string, resolved_at: string });
const worker = fields({
  dispatchId: string,
  taskId: string,
  agentTerminalHandle: string,
  runId: string,
  dispatchStatus: string,
  worktreeId: string,
  startOptions: fields({ launch: fields({ effective: fields({ agent: string, model: string, effort: string }) }) }),
});
const message = fields({ id: string, from_handle: string, to_handle: string, created_at: string, subject: string, type: string, body: string });
export const orcaResult = fields({
  runs: array(run),
  tasks: array(task),
  gates: array(gate),
  workers: array(worker),
  messages: array(message),
  dispatch: fields({ taskId: string, dispatchedAt: string, completedAt: string }),
  worker,
  nextCursor: string,
  page: fields({ nextCursor: string, hasMore: boolean }),
  scope: fields({ source: string }),
});
export const measurement = fields({ kind: string, round: number, cause: string });
export const routingEntry = fields({ task: string, tier: string, catalog: string, agent: string, model: string, effort: string, dispatch: string });
