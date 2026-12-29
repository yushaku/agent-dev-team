// Orca through its CLI, as docs/orca-contract.md records it: --json always, --environment local except for a worker's own mail, the Run passed explicitly.
import type { WorkerDone, WorkerLaunch } from '../domain/plan.ts';
import type { OrcaPrompt, OrcaQuestion, OrcaTask, OrcaWorker } from '../domain/snapshot.ts';
import type { Orca } from '../ports/orca.ts';
import { exec } from './exec.ts';

type Reply = { ok?: boolean; result?: Record<string, unknown>; error?: { code?: string; message?: string } };

const statuses = new Set(['pending', 'ready', 'dispatched', 'completed', 'failed', 'blocked']);

function toTask(row: unknown): OrcaTask | undefined {
  if (typeof row !== 'object' || row === null) {
    return undefined;
  }
  const { id, status, title } = row as Record<string, unknown>;
  return typeof id === 'string' && typeof status === 'string' && statuses.has(status)
    ? { id, status: status as OrcaTask['status'], title: typeof title === 'string' ? title : '' }
    : undefined;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;

const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.filter((row) => isRow(row)) : []);

const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one) => typeof one === 'string') : []);

function toWorker({ taskId, dispatchId, state, attention }: Row): OrcaWorker | undefined {
  return typeof taskId === 'string' && typeof dispatchId === 'string' && typeof state === 'string'
    ? { taskId, dispatchId, state, attention: texts(attention) }
    : undefined;
}

function toQuestion({ id, questionStatus, payload }: Row): OrcaQuestion | undefined {
  return typeof id === 'string' && questionStatus === 'pending' && isRow(payload) && typeof payload.dispatchId === 'string'
    ? { id, dispatchId: payload.dispatchId }
    : undefined;
}

/** With `--full` the payload is a JSON string; only a permission escalation has `approval` in it. */
function toPrompt({ type, payload }: Row): OrcaPrompt | undefined {
  if (type !== 'escalation' || typeof payload !== 'string') {
    return undefined;
  }
  const { dispatchId, approval } = JSON.parse(payload) as Row;
  if (typeof dispatchId !== 'string' || !isRow(approval) || typeof approval.approvalId !== 'string') {
    return undefined;
  }
  const { summary } = approval;
  return { id: approval.approvalId, dispatchId, title: isRow(summary) && typeof summary.title === 'string' ? summary.title : '' };
}

const found = <T>(value: unknown, read: (row: Row) => T | undefined): T[] =>
  rows(value)
    .map((row) => read(row))
    .filter((one) => one !== undefined);

/** A field the reply must have. */
function text(command: string, result: Record<string, unknown>, name: string): string {
  const value = result[name];
  if (typeof value !== 'string' || value === '') {
    throw new TypeError(`orca ${command}: no ${name} in the reply`);
  }
  return value;
}

/** `<repoId>::<path>` → the path. */
function workspacePath(workspace: string): string {
  const [, path] = /^.*?::(.+)$/.exec(workspace) ?? [];
  if (!path) {
    throw new Error(`orca worker-start: workspace "${workspace}" is not <repoId>::<path>`);
  }
  return path;
}

const orchestration = 'orchestration';

const flag = (name: string, value: string | undefined): string[] => (value === undefined ? [] : [name, value]);

const atPath = (path: string): string[] => ['--worktree', `path:${path}`];

const worktreeArgs = (worktree: WorkerLaunch['worktree']): string[] =>
  'path' in worktree ? atPath(worktree.path) : ['--worktree', 'new-child', '--name', worktree.newChild, '--base-branch', worktree.baseBranch];

/** Orca prints why a call failed, and how to recover, as JSON on stdout. */
const failure = (error: unknown): string => {
  const { message, stdout } = error as Error & { stdout?: string };
  return [message.trim(), stdout?.trim()].filter(Boolean).join('\n');
};

export function orcaCli(bin: string): Orca {
  async function request(command: string, args: readonly string[], input?: string, group = orchestration): Promise<Record<string, unknown>> {
    const name = group === orchestration ? `orca ${command}` : `orca ${group} ${command}`;
    let stdout: string;
    try {
      stdout = await exec(bin, [group, command, ...args, '--json'], undefined, input);
    } catch (error) {
      throw new Error(`${name} failed: ${failure(error)}`, { cause: error });
    }
    const reply = JSON.parse(stdout) as Reply;
    if (!reply.ok || !reply.result) {
      throw new Error(`${name}: ${reply.error?.code ?? 'error'}: ${reply.error?.message ?? stdout}`);
    }
    return reply.result;
  }
  /** The Orchestrator's calls: this machine's Orca. */
  const call = (command: string, args: readonly string[], input?: string) => request(command, [...args, '--environment', 'local'], input);

  return {
    async createRun(objective) {
      return text('run-create', await call('run-create', ['--objective', objective]), 'runId');
    },
    async tasks(runId) {
      const { tasks } = await call('task-list', ['--run', runId]);
      return Array.isArray(tasks) ? tasks.map((row) => toTask(row)).filter((task) => task !== undefined) : [];
    },
    async workers(runId) {
      return found((await call('worker-list', ['--run', runId, '--limit', '100'])).workers, toWorker);
    },
    async questions(runId) {
      return found((await call('inbox', ['--run', runId, '--pending-questions'])).messages, toQuestion);
    },
    async prompts(runId) {
      return found((await call('inbox', ['--run', runId, '--full', '--limit', '200'])).messages, toPrompt);
    },
    async createTask(runId, title, spec) {
      return text('task-create', await call('task-create', ['--run', runId, '--task-title', title, '--spec-file', '-'], spec), 'taskId');
    },
    async startWorker(runId, taskId, { worktree, agent, model, effort }) {
      const command = 'worker-start';
      const args = ['--run', runId, '--task', taskId, ...worktreeArgs(worktree), '--agent', agent, ...flag('--model', model), ...flag('--effort', effort)];
      const result = await call(command, args);
      return { dispatchId: text(command, result, 'dispatchId'), workspace: workspacePath(text(command, result, 'workspace')) };
    },
    async workerDone({ taskId, dispatchId, outcome, reportPath, subject, body }: WorkerDone) {
      // No --environment: from an agent it delivers no mail. No --run: the Dispatch names the Run whose mailbox gets it.
      const ids = ['--task-id', taskId, '--dispatch-id', dispatchId, '--report-path', reportPath];
      await request('send', ['--type', 'worker_done', '--outcome', outcome, ...ids, '--subject', subject, '--body-file', '-'], body);
    },
    async removeWorktree(path, discardUntracked) {
      const args = [...atPath(path), ...(discardUntracked ? ['--force'] : []), '--environment', 'local'];
      const { removed, removing } = await request('rm', args, undefined, 'worktree');
      // `removing` is only the start: it can still fail, or stop this session first.
      if (removed !== true) {
        const why = removing === true ? 'Orca is still removing it, and that can fail' : 'the reply does not confirm the removal';
        throw new Error(`orca worktree rm: ${path} is not removed yet: ${why}; nothing was recorded. Check orca worktree list, then team close again`);
      }
    },
  };
}
