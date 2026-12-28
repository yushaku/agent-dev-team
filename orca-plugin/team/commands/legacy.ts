// Commands not yet ported: listed here for `team --help`, run by bin/team-legacy.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { env, teamBin } from '../config/env.ts';
import { Refusal } from '../config/refusal.ts';

const script = join(import.meta.dirname, '../../../bin/team-legacy');

export const legacy = [
  { name: 'review', summary: 'review a build on a new Reviewer' },
  { name: 'fix', summary: 'fix round on the same Builder' },
  { name: 'rereview', summary: 'scoped re-review on the same Reviewer' },
  { name: 'precheck', summary: 'mechanical review checks' },
  { name: 'accept', summary: 'after a pass review, open Gate 2' },
  { name: 'status', summary: 'Tasks, Dispatches and reports' },
  { name: 'read', summary: 'last transcript messages' },
  { name: 'close', summary: 'finish an accepted feature' },
  { name: 'retry', summary: 'dispatch a failed worker again' },
  { name: 'pr-preflight', summary: 'checks before a PR' },
  { name: 'verify', summary: 'run commands.verify and log it' },
  { name: 'solo', summary: 'PO-invoked session with its own Task' },
  { name: 'submit', summary: 'check and send a worker report' },
  { name: 'whoami', summary: "this session's Orca identity" },
];

/** The command's block in the legacy help text. */
export function legacyHelp(name: string) {
  const r = spawnSync(script, ['help'], { encoding: 'utf8' });
  const lines = r.stdout.split('\n');
  const start = lines.findIndex((l) => l === `  ${name}` || l.startsWith(`  ${name} `));
  const end = lines.findIndex((l, i) => i > start && !l.startsWith('      '));
  return lines.slice(start, end).join('\n') + '\n';
}

const childEnv = () => ({ ...env, TEAM_SELF: teamBin() });

/** The stdout of a legacy command a ported one still relies on. */
export function legacyOutput(argv: string[]) {
  const r = spawnSync(script, argv, { encoding: 'utf8', env: childEnv(), stdio: ['ignore', 'pipe', 'inherit'] });
  if (r.status !== 0) {
    throw new Refusal(`team-legacy ${argv[0] ?? ''} failed`);
  }
  return r.stdout;
}

/** The prefilled report of a new Dispatch: path, role, run, task, dispatch, workspace, branch, prior review. */
export const legacySkeleton = (args: string[]) => legacyOutput(['skeleton', ...args]);

/** Same argv, stdio and exit code; signals sent to `team` reach the script. */
export function runLegacy(argv: string[]) {
  const child = spawn(script, argv, { stdio: 'inherit', env: childEnv() });
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
  const forward = (signal: NodeJS.Signals) => child.kill(signal);
  for (const signal of signals) {
    process.on(signal, forward);
  }
  child.on('exit', (code, signal) => {
    for (const s of signals) {
      process.off(s, forward);
    }
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exitCode = code ?? 1;
    }
  });
}
