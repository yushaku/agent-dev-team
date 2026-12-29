// `team inbox`: team-scoped findings of any project reach the team repo's store.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openSqliteStore } from '../adapters/sqlite-store.ts';
import { onFeature, type Team } from './on-feature.ts';

const add = (team: Team['team'], key: string, problem = 'p', scope = 'team') =>
  team('retro', 'add', '--scope', scope, '--key', key, '--problem', problem, '--evidence', 'e', '--proposal', `fix ${problem}`);

type Item = { key: string; count: number; state: string; feature?: string; problem: string; proposal: string; sources: { project: string }[] };

const items = async (team: Team['team']) => JSON.parse((await team('inbox', '--json')).out) as Item[];

async function withHome(work: (home: string) => Promise<void>): Promise<void> {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'team-home-')));
  try {
    await work(home);
  } finally {
    await rm(home, { recursive: true });
  }
}

void test('team findings of two projects are grouped by key, most frequent first; project findings and reruns add nothing', () =>
  withHome(async (teamHome) => {
    let first = '';
    await onFeature(
      async ({ team, dir }) => {
        first = dir;
        assert.equal((await add(team, 'alone')).code, 0);
        assert.equal((await add(team, 'slow-gate', 'first')).code, 0);
        assert.equal((await add(team, 'slow-gate', 'first')).code, 0);
        assert.equal((await add(team, 'own-script', 'p', 'project')).code, 0);
      },
      { teamHome },
    );
    await onFeature(
      async ({ team, dir }) => {
        await add(team, 'slow-gate', 'second');
        const listed = await items(team);
        assert.deepEqual(
          listed.map(({ key, count, state, problem, proposal, sources }) => ({ key, count, state, problem, proposal, sources })),
          [
            {
              key: 'slow-gate',
              count: 2,
              state: 'open',
              problem: 'second',
              proposal: 'fix second',
              sources: [first, dir].map((project) => ({ project, feature: 'f', run_id: 'run_1' })),
            },
            { key: 'alone', count: 1, state: 'open', problem: 'p', proposal: 'fix p', sources: [{ project: first, feature: 'f', run_id: 'run_1' }] },
          ],
        );
        assert.match((await team('inbox')).out, /^slow-gate \(2\) open\n {2}problem: second\n {2}proposal: fix second\n {2}from: /);
      },
      { teamHome },
    );
  }));

void test('triage: a feature handles an item once its Run is closed; decline removes it', () =>
  onFeature(async ({ team }) => {
    await add(team, 'a');
    await add(team, 'b');
    assert.equal((await team('inbox', 'triage', 'a', '--feature', 'f')).code, 0);
    assert.equal((await team('inbox', 'triage', 'b', '--decline', '--because', 'rare')).code, 0);
    assert.deepEqual(
      (await items(team)).map(({ key, state, feature }) => [key, state, feature]),
      [['a', 'triaged', 'f']],
    );
    assert.match((await team('inbox')).out, /^a \(1\) triaged: f\n/);
    assert.equal((await team('close', '--override', 'close-before-gate2', '--because', 'done')).code, 0);
    assert.deepEqual(
      (await items(team)).map(({ key, state }) => [key, state]),
      [['a', 'handled']],
    );
  }));

void test('triage refuses an unknown key, both or neither of --feature and --decline, and a decline without why', () =>
  onFeature(async ({ team }) => {
    assert.deepEqual(await team('inbox'), { code: 0, out: 'inbox is empty\n', err: '' });
    await add(team, 'a');
    const refusals: [RegExp, ...string[]][] = [
      [/no feedback "nope"/, 'nope', '--feature', 'f'],
      [/either --feature or --decline/, 'a'],
      [/either --feature or --decline/, 'a', '--feature', 'f', '--decline', '--because', 'x'],
      [/--decline needs --because/, 'a', '--decline'],
      [/--because goes with --decline/, 'a', '--feature', 'f', '--because', 'x'],
    ];
    // One at a time: the command line reports through process.exitCode.
    await refusals.reduce(async (before, [message, ...argv]) => {
      await before;
      const refused = await team('inbox', 'triage', ...argv);
      assert.equal(refused.code, 1);
      assert.match(refused.err, message);
    }, Promise.resolve());
    assert.deepEqual(
      (await items(team)).map(({ state }) => state),
      ['open'],
    );
  }));

void test('a team store that cannot be written leaves the finding recorded and says the fix in one line; a rerun delivers it', () =>
  withHome(async (root) => {
    const teamHome = join(root, 'repo');
    await onFeature(
      async ({ team, record }) => {
        const failed = await add(team, 'a');
        assert.equal(failed.code, 1);
        assert.match(failed.err, /^team: not in the team inbox \(.*AGENT_TEAM_HOME.*rerun the same team retro add\n$/);
        assert.equal((await record()).at(-1)?.type, 'retro.finding');
        assert.equal((await team('inbox')).code, 1);
        // A file where the store's folder goes.
        await mkdir(teamHome);
        await writeFile(join(teamHome, '.team'), '');
        assert.match((await add(team, 'a')).err, /^team: not in the team inbox \(.*\n$/);
        await rm(join(teamHome, '.team'));
        assert.equal((await add(team, 'a')).code, 0);
        const store = openSqliteStore(join(teamHome, '.team', 'team.db'));
        assert.deepEqual(
          store.read('inbox').map(({ type, runId }) => [type, runId]),
          [['feedback.received', '-']],
        );
        store.close();
      },
      { teamHome },
    );
  }));
