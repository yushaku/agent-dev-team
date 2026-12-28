import { spawnSync } from 'node:child_process';
import { object, parse } from '../../ledger/json.ts';
import { orcaBin, orcaEnvironment } from '../config/env.ts';
import { Refusal } from '../config/refusal.ts';

function receipt(stdout: string) {
  try {
    return object(parse(stdout));
  } catch {
    return {};
  }
}

/** Runs orca with --json and returns `.result`; refuses with the full receipt. */
export function orcaCall(args: string[]): unknown {
  const r = spawnSync(orcaBin(), [...args, '--environment', orcaEnvironment(), '--json'], { encoding: 'utf8', maxBuffer: 32 << 20 });
  const out = receipt(r.stdout);
  if (r.status === 0 && out.ok === true) {
    return out.result;
  }
  const what = `orca ${args.slice(0, 2).join(' ')}`;
  const why = r.status === 0 ? 'returned no ok receipt' : 'failed (see receipt above; recover per the orchestration guide, do not blindly rerun)';
  throw new Refusal(`${[r.stdout, r.stderr, r.error?.message].filter(Boolean).join('\n')}\nteam: ${what} ${why}`);
}
