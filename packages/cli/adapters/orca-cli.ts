// Orca through its CLI. The calls are wired one per use case as commands are built.
import type { Orca } from '../ports/orca.ts';

const notWired = (call: string) => new Error(`orca adapter: ${call} is not wired yet`);

export const orcaCli: Orca = {
  createRun: () => Promise.reject(notWired('createRun')),
  tasks: () => Promise.resolve([]),
  ensureTask: () => Promise.reject(notWired('ensureTask')),
  dispatch: () => Promise.reject(notWired('dispatch')),
};
