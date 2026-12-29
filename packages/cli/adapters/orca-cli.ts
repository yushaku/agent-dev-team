// Orca through its CLI, as docs/orca-contract.md records it: always --environment local --json, the Run passed explicitly.
import type { OrcaTask } from '../domain/snapshot.ts';
import type { Orca } from '../ports/orca.ts';
import { exec } from './exec.ts';

type Reply = { ok?: boolean; result?: Record<string, unknown>; error?: { code?: string; message?: string } };

const notWired = (call: string) => new Error(`orca adapter: ${call} is not wired yet`);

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

export function orcaCli(bin: string): Orca {
  async function call(command: string, args: readonly string[]): Promise<Record<string, unknown>> {
    let stdout: string;
    try {
      stdout = await exec(bin, ['orchestration', command, ...args, '--environment', 'local', '--json']);
    } catch (error) {
      throw new Error(`orca ${command} failed: ${(error as Error).message}`, { cause: error });
    }
    const reply = JSON.parse(stdout) as Reply;
    if (!reply.ok || !reply.result) {
      throw new Error(`orca ${command}: ${reply.error?.code ?? 'error'}: ${reply.error?.message ?? stdout}`);
    }
    return reply.result;
  }

  return {
    async createRun(objective) {
      const { runId } = await call('run-create', ['--objective', objective]);
      if (typeof runId !== 'string') {
        throw new TypeError('orca run-create: no runId in the reply');
      }
      return runId;
    },
    async tasks(runId) {
      const { tasks } = await call('task-list', ['--run', runId]);
      return Array.isArray(tasks) ? tasks.map((row) => toTask(row)).filter((task) => task !== undefined) : [];
    },
    ensureTask: () => Promise.reject(notWired('ensureTask')),
    dispatch: () => Promise.reject(notWired('dispatch')),
  };
}
