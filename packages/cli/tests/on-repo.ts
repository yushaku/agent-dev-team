// A feature on a real repository: `team dispatch` makes real linked worktrees, workers commit there and hand in with `team submit`.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { exec } from '../adapters/exec.ts';
import { gitCli } from '../adapters/git-cli.ts';
import type { ProjectConfig } from '../domain/config.ts';
import type { TeamEvent } from '../domain/events.ts';
import type { WorkerLaunch } from '../domain/plan.ts';
import type { Orca } from '../ports/orca.ts';
import { onFeature, type Result, type Team } from './on-feature.ts';

export const branch = 'feat/f';

export const git = (cwd: string, ...args: string[]): Promise<string> => exec('git', args, cwd);

/** Writes and commits a file; returns the commit. */
export async function commit(cwd: string, name: string, content = name): Promise<string> {
  await mkdir(dirname(join(cwd, name)), { recursive: true });
  await writeFile(join(cwd, name), content);
  await git(cwd, 'add', name);
  await git(cwd, 'commit', '-q', '-m', name);
  return git(cwd, 'rev-parse', 'HEAD');
}

export type Repo = Team & {
  /** The worktree of a dispatched ticket, e.g. '01'. */
  readonly worktree: (ticket: string) => string;
  /** The spec of the latest Task. */
  readonly spec: () => string;
  /** Dispatches `role` on the ticket. */
  readonly send: (role: string, ticket: string) => Promise<Result>;
  /** The worker of the ticket's latest Task for `role` hands in, at its worktree's HEAD. */
  readonly submit: (role: string, ticket: string, verdict: string) => Promise<Result>;
  /** Builder commits `file`, reviewer passes; returns the reviewer's submit. */
  readonly pass: (ticket: string, file: string, content?: string) => Promise<Result>;
  readonly events: (type: string) => Promise<readonly TeamEvent[]>;
  readonly approveGate2: () => Promise<void>;
  readonly removed: { readonly path: string; readonly force: boolean }[];
  /** Replaces the fake that only keeps the calls in `removed`. */
  readonly removeWith: (remove: Orca['removeWorktree']) => void;
};

/** Gate 1 approved with `tickets` (`01`, or `02:01` when 01 blocks it); the main checkout stays on `main`. */
export function onRepo(
  tickets: readonly string[],
  work: (repo: Repo) => Promise<void>,
  config: Partial<ProjectConfig> = {},
  options: Pick<NonNullable<Parameters<typeof onFeature>[1]>, 'telemetry' | 'sessions' | 'git'> = {},
): Promise<void> {
  const worktrees = new Map<string, string>();
  const specs: string[] = [];
  const removed: Repo['removed'] = [];
  let root = '';
  let remove: Orca['removeWorktree'] = (path, force) => {
    removed.push({ path, force });
    return Promise.resolve();
  };
  /** Where each Dispatch runs; a Task's title starts with its ticket. */
  const places = new Map<string, string>();
  let titled = '';
  const placed = (taskId: string, path: string) => {
    worktrees.set(titled.slice(0, 2), path);
    places.set(`ctx_of_${taskId}`, path);
    return { dispatchId: `ctx_of_${taskId}`, workspace: path };
  };
  const orca: Partial<Orca> = {
    createTask: (_run, title, spec) => {
      titled = title;
      return Promise.resolve(`task_${String(specs.push(spec))}`);
    },
    startWorker: async (_run, taskId, { worktree }: WorkerLaunch) => {
      if ('path' in worktree) {
        return placed(taskId, worktree.path);
      }
      const path = join(root, '.git', worktree.newChild);
      await git(root, 'worktree', 'add', '-q', '-b', worktree.newChild, path, worktree.base);
      return placed(taskId, path);
    },
    followUp: (_run, dispatch, title, spec) => {
      titled = title;
      const taskId = `task_${String(specs.push(spec))}`;
      placed(taskId, places.get(dispatch) ?? assert.fail(`no Dispatch ${dispatch}`));
      return Promise.resolve({ taskId, dispatchId: `ctx_of_${taskId}` });
    },
    workerDone: () => Promise.resolve(),
    removeWorktree: (path, force) => remove(path, force),
  };
  const prepare = async (dir: string) => {
    root = dir;
    await git(dir, 'init', '-q', '-b', 'main');
    await git(dir, 'config', 'user.name', 't');
    await git(dir, 'config', 'user.email', 't@t');
    await git(dir, 'config', 'commit.gpgsign', 'false');
    await commit(dir, 'base.txt');
  };
  return onFeature(
    async (team) => {
      await team.team('gate', 'open', 'gate1', '--material', 'm.md');
      const planned = tickets.flatMap((ticket) => ['--ticket', ticket.replace(/^(\d+)/, 't/$1-x.md')]);
      assert.equal((await team.team('gate', 'resolve', 'gate1', '--approve', '--answer', 'ok', ...planned)).code, 0);
      const worktree = (ticket: string) => worktrees.get(ticket) ?? assert.fail(`ticket ${ticket} has no worktree`);
      const events: Repo['events'] = async (type) => (await team.record()).filter((event) => event.type === type);
      const send: Repo['send'] = async (role, ticket) => {
        const sent = await team.team('dispatch', role, '--ticket', ticket);
        assert.equal(sent.code, 0, sent.err);
        return sent;
      };
      const submit: Repo['submit'] = async (role, ticket, verdict) => {
        const task = (await events('task.dispatched')).findLast(({ data }) => data.ticket === ticket && data.role === role);
        assert.ok(task);
        const path = worktree(ticket);
        const report = join('.team', 'f', `${ticket}-${role}.md`);
        await mkdir(dirname(join(path, report)), { recursive: true });
        await writeFile(join(path, report), 'report');
        const head = await git(path, 'rev-parse', 'HEAD');
        const step = ['--round', String(task.data.round), '--attempt', String(task.data.attempt)];
        const flags = ['--ticket', ticket, '--role', role, ...step, '--verdict', verdict, '--report', report, '--commit', head];
        const done = await team.teamIn(path, 'submit', ...flags);
        assert.equal(done.code, 0, done.err);
        return done;
      };
      const pass: Repo['pass'] = async (ticket, file, content) => {
        await send('builder', ticket);
        await commit(worktree(ticket), file, content);
        await submit('builder', ticket, 'implemented');
        await send('reviewer', ticket);
        return submit('reviewer', ticket, 'pass');
      };
      const approveGate2 = async () => {
        await team.team('gate', 'open', 'gate2', '--material', 'm.md');
        await team.team('gate', 'resolve', 'gate2', '--approve', '--answer', 'ok');
      };
      const removeWith: Repo['removeWith'] = (other) => {
        remove = other;
      };
      const spec = () => specs.at(-1) ?? '';
      await work({ ...team, worktree, spec, send, submit, pass, events, approveGate2, removed, removeWith });
    },
    {
      config: { catalog: { work: { agent: 'claude' } }, tiers: { fast: [], work: ['work'], top: ['work'] }, ...config },
      orca,
      git: gitCli,
      prepare,
      ...options,
    },
  );
}
