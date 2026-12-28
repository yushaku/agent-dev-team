// Commands not yet ported: listed here for `team --help`, run by bin/team-legacy.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { env } from '../config/env.ts';

const script = join(import.meta.dirname, '../../../bin/team-legacy');

export const legacy = [
  { name: 'init', summary: 'worktree, .team, Orca Run' },
  { name: 'spec', summary: 'write a Task spec' },
  { name: 'task', summary: 'create the Orca Task' },
  { name: 'dispatch', summary: 'start the worker' },
  { name: 'start', summary: 'spec + task + dispatch' },
  { name: 'review', summary: 'review a build on a new Reviewer' },
  { name: 'fix', summary: 'fix round on the same Builder' },
  { name: 'rereview', summary: 'scoped re-review on the same Reviewer' },
  { name: 'precheck', summary: 'mechanical review checks' },
  { name: 'accept', summary: 'after a pass review, open Gate 2' },
  { name: 'status', summary: 'Tasks, Dispatches and reports' },
  { name: 'board', summary: 'set the workspace status' },
  { name: 'read', summary: 'last transcript messages' },
  { name: 'close', summary: 'finish an accepted feature' },
  { name: 'retry', summary: 'dispatch a failed worker again' },
  { name: 'pr-preflight', summary: 'checks before a PR' },
  { name: 'verify', summary: 'run commands.verify and log it' },
  { name: 'solo', summary: 'PO-invoked session with its own Task' },
  { name: 'submit', summary: 'check and send a worker report' },
  { name: 'agents', summary: 'agents and models on this host' },
  { name: 'whoami', summary: "this session's Orca identity" },
];

/** The command's block in the legacy help text. */
export function legacyHelp(name: string) {
  const r = spawnSync(script, ['help'], { encoding: 'utf8' });
  const lines = r.stdout.split('\n');
  const start = lines.findIndex((l) => l === `  ${name}` || l.startsWith(`  ${name} `));
  const end = lines.findIndex((l, i) => i > start && !l.startsWith('      '));
  const flags = lines.indexOf('Spec flags:');
  const spec = name === 'spec' || name === 'start' ? ['', ...lines.slice(flags, lines.indexOf('', flags))] : [];
  return [...lines.slice(start, end), ...spec].join('\n') + '\n';
}

/** Same argv, stdio and exit code; signals sent to `team` reach the script. */
export function runLegacy(argv: string[]) {
  const self = env.TEAM_SELF;
  const child = spawn(script, argv, { stdio: 'inherit', env: self ? env : { ...env, TEAM_SELF: join(script, '../team') } });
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
