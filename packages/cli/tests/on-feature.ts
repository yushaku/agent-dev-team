// A feature on a real store, with a fake Git and Orca: what the command tests run on.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDirectory, isFile } from '../adapters/files.ts';
import { scriptHooks } from '../adapters/integrations.ts';
import { openSqliteStore } from '../adapters/sqlite-store.ts';
import { noopTelemetry } from '../adapters/telemetry-noop.ts';
import { defaultConfig, type ProjectConfig } from '../domain/config.ts';
import type { NewEvent, TeamEvent } from '../domain/events.ts';
import type { Git } from '../ports/git.ts';
import type { Orca } from '../ports/orca.ts';
import { runApp } from '../shell/app.ts';
import type { Deps } from '../shell/deps.ts';

export type Result = { readonly code: number; readonly out: string; readonly err: string };
export type Team = {
  /** The main checkout. */
  readonly dir: string;
  /** Runs one command line. */
  readonly team: (...argv: string[]) => Promise<Result>;
  /** Runs it from another worktree. */
  readonly teamIn: (worktree: string, ...argv: string[]) => Promise<Result>;
  /** Appends an event a command that does not exist yet would record; returns the feature's events. */
  readonly record: (...events: Pick<NewEvent, 'type' | 'data' | 'idemKey'>[]) => Promise<readonly TeamEvent[]>;
};

type Options = {
  readonly config?: Partial<ProjectConfig>;
  /** In place of `config`, for a load that changes or fails. */
  readonly loadConfig?: Deps['config']['load'];
  readonly orca?: Partial<Orca>;
  readonly git?: Partial<Git>;
  readonly telemetry?: Deps['telemetry'];
  readonly sessions?: Deps['sessions'];
  /** The team repo; the project itself by default, never the real one. */
  readonly teamHome?: string;
  /** TEAM_FEATURE is not set; else it is `f`. */ readonly noEnv?: boolean;
  /** Every NN-slug.md is a file by default, so that a plan needs none written. */ readonly isFile?: Deps['isFile'];
  /** Before `team init`. */ readonly prepare?: (dir: string) => Promise<void>;
};

/** The commands about one Run, up to what ends a command in a sentence; `team integrate refs/…` is Git's reflog text. */
const runCommands =
  /\bteam (?:(?:dispatch|integrate(?! refs)|next|status|log)\b|gate (?:open|resolve)|tracker (?:pending|done|link)|close(?! runs))[^,;()\n]*/g;

/** Whatever `team` prints, a command in it names its feature: run later or elsewhere, a bare one may pick another Run. */
function assertNamed(printed: string): void {
  const bare = [...printed.matchAll(runCommands)].map(([command]) => command).filter((command) => !command.includes(' --feature '));
  assert.deepEqual(bare, [], 'a printed team command does not name its feature');
}

/** A feature `f` after `team init`. */
export async function onFeature(
  work: (team: Team) => Promise<void>,
  {
    config = {},
    loadConfig = () => ({ ...defaultConfig, ...config }),
    orca = {},
    git = {},
    telemetry = noopTelemetry,
    sessions = {},
    teamHome,
    noEnv = false,
    isFile: fileExists = async (path) => /\/\d{2}-[a-z0-9-]+\.md$/.test(path) || (await isFile(path)),
    prepare,
  }: Options = {},
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'team-gate-'));
  const notUsed = () => Promise.reject(new Error('not used'));
  const teamIn: Team['teamIn'] = async (worktree, ...argv) => {
    const out: string[] = [];
    const err: string[] = [];
    const deps: Deps = {
      cwd: worktree,
      featureFromEnv: noEnv ? undefined : 'f',
      teamBin: '/bin/team',
      skillsDir: '/skills',
      teamHome: teamHome ?? dir,
      git: {
        worktree: () => Promise.resolve(worktree),
        commonDir: () => Promise.resolve(join(dir, '.git')),
        branch: () => Promise.resolve('feat/f'),
        commit: (_cwd, ref) => Promise.resolve(ref === 'none' ? undefined : `full-${ref}`),
        ensureBranch: () => Promise.resolve(),
        findBranch: () => Promise.resolve({ head: 'full-feature' }),
        // Every worktree's work is already in the feature branch: a passed ticket integrates without a merge.
        isAncestor: () => Promise.resolve(true),
        mergeBase: () => Promise.resolve(undefined),
        mergeTree: notUsed,
        commitTree: notUsed,
        moveBranch: notUsed,
        fastForward: notUsed,
        changes: () => Promise.resolve([]),
        ...git,
      },
      orca: {
        createRun: () => Promise.resolve('run_1'),
        tasks: () => Promise.resolve([]),
        workers: () => Promise.resolve([]),
        questions: () => Promise.resolve([]),
        prompts: () => Promise.resolve([]),
        createTask: notUsed,
        startWorker: notUsed,
        followUp: notUsed,
        workerDone: notUsed,
        removeWorktree: notUsed,
        ...orca,
      },
      config: { load: loadConfig },
      telemetry,
      sessions,
      hooks: scriptHooks,
      openStore: openSqliteStore,
      isFile: fileExists,
      isDirectory,
      io: { out: (text) => out.push(text), err: (text) => err.push(text) },
    };
    await runApp(deps, argv);
    const code = Number(process.exitCode ?? 0);
    process.exitCode = 0;
    assertNamed(out.join('') + err.join(''));
    return { code, out: out.join(''), err: err.join('') };
  };
  const team: Team['team'] = (...argv) => teamIn(dir, ...argv);
  const record: Team['record'] = (...events) => {
    const store = openSqliteStore(join(dir, '.team', 'team.db'));
    try {
      store.append(events.map((event) => ({ ...event, v: 1, feature: 'f', runId: 'run_1', actor: 'orchestrator' })));
      return Promise.resolve(store.read('f'));
    } finally {
      store.close();
    }
  };
  try {
    await prepare?.(dir);
    assert.equal((await team('init', 'f', '--objective', 'o')).code, 0);
    await work({ dir, team, teamIn, record });
  } finally {
    await rm(dir, { recursive: true });
  }
}
