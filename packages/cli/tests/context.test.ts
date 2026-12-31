// Which feature a command is about, and the refusal when that feature has no Run.
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { exec } from '../adapters/exec.ts';
import { isFile } from '../adapters/files.ts';
import { gitCli } from '../adapters/git-cli.ts';
import { openSqliteStore } from '../adapters/sqlite-store.ts';
import { resolvePlace } from '../shell/context.ts';
import type { Deps } from '../shell/deps.ts';
import { onFeature, type Team } from './on-feature.ts';

const objective = '--objective';
const openGate1 = ['gate', 'open', 'gate1', '--material', 'm.md'];
const otherName = 'work/other-name';

type Run = Team & { readonly checkout: (branch: string) => void };

/** Feature `f` on `feat/f`; the command runs on `main` until `checkout`. */
const onMain = (work: (run: Run) => Promise<void>, noEnv = true): Promise<void> => {
  let current = 'main';
  const checkout: Run['checkout'] = (branch) => {
    current = branch;
  };
  return onFeature((team) => work({ ...team, checkout }), { noEnv, git: { branch: () => Promise.resolve(current) } });
};
const init = ({ team }: Team, feature: string) => team('init', feature, objective, 'o');
const closeRun = ({ team }: Team, feature: string) => team('close', '--feature', feature, '--override', 'close-before-gate2', '--because', 'abandoned');
const featureOf = async ({ team }: Team, ...flags: string[]): Promise<string> =>
  (JSON.parse((await team('status', '--json', ...flags)).out) as { feature: string }).feature;

void test('the flag, then TEAM_FEATURE, come before the branch and the open Run', () =>
  onMain(async (run) => {
    await init(run, 'g');
    run.checkout('feat/g');
    assert.equal(await featureOf(run), 'f');
    assert.equal(await featureOf(run, '--feature', 'h'), 'h');
  }, false));

void test('the only open Run, from any branch, for reads and writes', () =>
  onMain(async (run) => {
    assert.equal(await featureOf(run), 'f');
    assert.equal((await run.team(...openGate1)).code, 0);
    assert.deepEqual(
      (await run.record()).map(({ type }) => type),
      ['run.started', 'gate.opened'],
    );
    await init(run, 'g');
    await closeRun(run, 'f');
    assert.equal(await featureOf(run), 'g');
  }));

void test('the Run on the current branch, whatever the branch is called, also once closed', () =>
  onMain(async (run) => {
    await run.team('init', 'g', objective, 'o', '--branch', otherName);
    run.checkout(otherName);
    assert.equal(await featureOf(run), 'g');
    await closeRun(run, 'g');
    assert.equal(await featureOf(run), 'g');
    await run.team('init', 'h', objective, 'o', '--branch', otherName);
    assert.equal(await featureOf(run), 'h');
  }));

void test('several open Runs: refused with their list, nothing recorded', () =>
  onMain(async (run) => {
    await init(run, 'g');
    const refusal = { code: 1, out: '', err: 'team: several features have an open Run: f (run_1, feat/f), g (run_1, feat/g)\n  fix: --feature <f>\n' };
    assert.deepEqual(await run.team(...openGate1), refusal);
    assert.deepEqual(await run.team('status'), refusal);
    assert.equal((await run.record()).length, 1);
  }));

const otherRun = 'on the branch of another Run, a printed command still names its own: run as printed, it reaches that Run';
void test(otherRun, () =>
  onMain(async (run) => {
    await init(run, 'g');
    run.checkout('feat/g');
    const refused = await run.team('gate', 'resolve', 'gate1', '--reject', '--answer', 'no', '--feature', 'f');
    assert.equal(refused.err, 'team: gate1 is not open\n  fix: open it first: team gate open <gate1 or gate2> --feature f --material <path>\n');
    const { out } = await run.team(...openGate1, '--feature', 'f');
    assert.match(out, /team gate resolve gate1 --feature f --approve/);
    assert.match((await run.team('next', '--feature', 'f')).out, /team gate resolve gate1 --feature f --approve/);
    assert.equal((await run.record()).at(-1)?.type, 'gate.opened');
    const { err } = await run.team('close', '--feature', 'g');
    assert.match(err, /not approved gate2[^\n]*\n {2}fix: team next --feature g lists what comes before it, or --override close-before-gate2/);
  }),
);

void test('an objective of several lines or over 72 characters is refused: it is the Run title', () =>
  onMain(async (run) => {
    const fix = '  fix: a one-line title of at most 72 characters; the request itself goes in the spec\n';
    assert.deepEqual(await run.team('init', 'g', objective, 'line one\nline two'), { code: 1, out: '', err: `team: --objective is not one line\n${fix}` });
    assert.deepEqual(await run.team('init', 'g', objective, 'x'.repeat(73)), { code: 1, out: '', err: `team: --objective has 73 characters\n${fix}` });
    assert.equal((await run.team('init', 'g', objective, 'x'.repeat(72))).code, 0);
  }));

void test('no open Run: refused with team init and the closed features', () =>
  onMain(async (run) => {
    await closeRun(run, 'f');
    const { code, err } = await run.team('status');
    assert.equal(code, 1);
    assert.equal(err, 'team: no feature has an open Run\n  fix: team init <f> --objective "<text>", or --feature <f> for a closed one: f\n');
  }));

const writes: readonly (readonly string[])[] = [
  openGate1,
  ['gate', 'resolve', 'gate1', '--reject', '--answer', 'no'],
  ['dispatch', 'builder', '--ticket', '01'],
  ['submit', '--ticket', '01', '--role', 'builder', '--round', '1', '--attempt', '1', '--verdict', 'implemented', '--report', 'r.md'],
  ['close'],
];
for (const argv of writes) {
  void test(`a feature without a Run is refused by ${argv.join(' ')}, and can still be read`, () =>
    onMain(async (run) => {
      await writeFile(join(run.dir, 'r.md'), 'report');
      const other = ['--feature', 'other'];
      const refusal = { code: 1, out: '', err: 'team: feature "other" has no Run\n  fix: team init other --objective "<text>"\n' };
      assert.deepEqual(await run.team(...argv, ...other), refusal);
      assert.deepEqual(await run.team('log', ...other), { code: 0, out: '', err: '' });
      assert.equal((await run.team('status', ...other)).code, 0);
    }));
}

void test('the store is <main checkout>/.team/team.db, also from a linked worktree, and .team/ is created', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'team-store-')));
  try {
    const main = join(root, 'main');
    const linked = join(root, 'linked');
    await exec('git', ['init', '-q', '-b', 'main', main], root);
    await exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'base'], main);
    await exec('git', ['worktree', 'add', '-q', '-b', 'side', linked], main);
    const { storePath } = await resolvePlace({ git: gitCli, cwd: linked } as Deps);
    assert.equal(storePath, join(main, '.team', 'team.db'));
    openSqliteStore(storePath).close();
    assert.ok(await isFile(storePath));
  } finally {
    await rm(root, { recursive: true });
  }
});
