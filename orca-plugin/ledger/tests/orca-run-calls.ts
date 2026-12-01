// The recorded Orca CLI answers of the run-detail golden test, shared with the run-report test.
export const date = '2026-11-13T00:00:00Z';
export const now = Date.parse(date) / 1000 + 600;
export const calls = {
  'run-list': { runs: [{ id: 'run_a', created_at: date, objective: 'sample' }] },
  'task-list': {
    tasks: [
      {
        id: 'task_a',
        task_title: 'builder: fix test',
        status: 'completed',
        created_at: date,
        spec: 'Measurement: {"kind":"fix","round":2,"cause":"defect"}',
      },
    ],
  },
  'worker-list': { workers: [{ dispatchId: 'd', taskId: 'task_a', agentTerminalHandle: 'term' }] },
  'worker-show': {
    dispatch: { taskId: 'task_a', dispatchedAt: date, status: 'completed' },
    worker: {
      worktreeId: 'root::/sample/repo',
      startOptions: { launch: { effective: { agent: 'codex', model: 'test' } } },
    },
  },
  'gate-list': {
    gates: [
      {
        id: 'g',
        task_id: 'task_a',
        question: 'Ready?',
        status: 'resolved',
        resolution: 'approve',
        created_at: date,
        resolved_at: date,
      },
    ],
  },
  inbox: {
    messages: [{ id: 'm', from_handle: 'dispatch:d', to_handle: 'run:run_a', created_at: date, body: 'sent' }],
  },
};
