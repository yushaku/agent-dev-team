// Commands not yet ported: listed here for `team --help`, run by bin/team-legacy.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { env } from '../config/env.ts';

const script = join(import.meta.dirname, '../../../bin/team-legacy');

export const legacy = [
  { name: 'init', args: '<feature> --objective TEXT [--branch B] [--base REF] [--here]', summary: 'worktree, .team, Orca Run' },
  { name: 'spec', args: '[feature] <role> [spec flags]', summary: 'write a Task spec' },
  { name: 'task', args: '[feature] <spec> [--title TEXT] [--deps ID,ID]', summary: 'create the Orca Task' },
  { name: 'dispatch', args: '[feature] <task-id|spec> [--terminal H | --reuse ROLE | --catalog A]', summary: 'start the worker' },
  { name: 'start', args: '[feature] <spec|role> [flags]', summary: 'spec + task + dispatch' },
  { name: 'review', args: '[feature] --catalog A [flags]', summary: 'review a build on a new Reviewer' },
  { name: 'fix', args: '[feature] [flags]', summary: 'fix round on the same Builder' },
  { name: 'rereview', args: '[feature] [flags]', summary: 'scoped re-review on the same Reviewer' },
  { name: 'precheck', args: '[feature] [--base REF]', summary: 'mechanical review checks' },
  { name: 'accept', args: '[feature] [--read-as V] [--material PATH] [--unreviewed REASON]', summary: 'after a pass review, open Gate 2' },
  { name: 'status', args: '[feature] [--json]', summary: 'Tasks, Dispatches and reports' },
  { name: 'board', args: '[feature] <todo|in-progress|in-review|completed>', summary: 'set the workspace status' },
  { name: 'read', args: '[feature] <task-id|role> [--last N]', summary: 'last transcript messages' },
  { name: 'close', args: '[feature] [--merge] [--remove-worktree [--delete-branch]]', summary: 'finish an accepted feature' },
  { name: 'retry', args: '[feature] <task-id|role> --reason TEXT [--catalog A]', summary: 'dispatch a failed worker again' },
  { name: 'pr-preflight', args: '[feature] <target> [--remote R]', summary: 'checks before a PR' },
  { name: 'verify', args: '[feature] [--reuse]', summary: 'run commands.verify and log it' },
  { name: 'solo', args: '<feature> --role qc --goal TEXT [flags]', summary: 'PO-invoked session with its own Task' },
  { name: 'submit', args: '<report> [--summary <text>] [--check] [--from <id>]', summary: 'check and send a worker report' },
  { name: 'agents', args: '[--json | --check]', summary: 'agents and models on this host' },
  { name: 'whoami', args: '', summary: "this session's Orca identity" },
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
