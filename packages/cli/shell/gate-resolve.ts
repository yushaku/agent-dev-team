// Where the ticket files of `team gate resolve` are: a relative path starts at the caller's directory, which the use case does not know.
import { resolve } from 'node:path';
import { gateResolve, type GateResolveInput } from '../usecases/gate-resolve.ts';
import type { Deps } from './deps.ts';
import { runCommand, type RunOptions } from './pipeline.ts';

export async function runGateResolve(deps: Deps, input: Omit<GateResolveInput, 'tickets'>, flags: readonly string[], options: RunOptions): Promise<number> {
  const tickets = await Promise.all(
    flags.map(async (flag) => {
      const file = resolve(deps.cwd, flag.replace(/(?<=\.md):.*$/, ''));
      return { flag, file, exists: await deps.isFile(file) };
    }),
  );
  return runCommand(deps, gateResolve, { ...input, tickets }, options);
}
