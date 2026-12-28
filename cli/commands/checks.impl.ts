// verify, precheck and pr-preflight on the feature workspace.
import { preflight } from '../checks/preflight.ts';
import { precheck } from '../checks/precheck.ts';
import { verifyAtHead } from '../checks/verify.ts';
import { headOf } from '../state/repo.ts';
import { factsOf, lastOfRole, runInfo } from '../state/run.ts';
import { readState } from '../state/store.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { say } from './output.ts';
import type { PreflightFlags } from './pr-preflight.spec.ts';
import type { PrecheckFlags } from './precheck.spec.ts';
import { passed, round } from './rounds.impl.ts';
import type { CheckFlags } from './verify.spec.ts';

export async function runVerify(this: Context, { reuse = false }: CheckFlags) {
  const { dir, project } = open(this.feature);
  if (!(await verifyAtHead(project, dir, runInfo(readState(dir)).path, reuse))) {
    process.exitCode = 1;
  }
}

export function runPrecheck(this: Context, flags: PrecheckFlags) {
  const { base, dir, info, order, tasks } = round(this.feature, open);
  const [id = '', builder] = lastOfRole(tasks, 'builder') ?? [];
  const { must, text } = precheck({
    workspace: info.path,
    dir,
    base: flags.base || passed(order, info.path).base || base,
    branch: base,
    at: headOf(info.path),
    ticket: (builder && factsOf(builder, `tasks.${id}`)?.ticket) ?? null,
  });
  say(text);
  if (must > 0) {
    process.exitCode = 1;
  }
}

export function runPreflight(this: Context, { remote }: PreflightFlags, target: string) {
  const { dir } = open(this.feature);
  for (const line of preflight(runInfo(readState(dir)).path, target, remote || 'origin')) {
    say(line);
  }
}
