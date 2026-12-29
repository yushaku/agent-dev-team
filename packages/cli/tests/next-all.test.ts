// `team next --all`: the items of every open Run, each command naming its feature.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onFeature, type Team } from './on-feature.ts';

const nothing = 'nothing to do; end the turn\n';

/** Feature `f` with its plan approved (ticket 01) and feature `g` with gate1 open. */
const twoRuns = (work: (team: Team) => Promise<void>, failing?: string): Promise<void> => {
  let runs = 0;
  let broken: string | undefined;
  return onFeature(
    async (team) => {
      const run = async (...argv: string[]) => {
        const done = await team.team(...argv);
        assert.equal(done.code, 0, done.err);
      };
      await run('init', 'g', '--objective', 'o');
      await run('gate', 'open', 'gate1', '--material', 'm.md', '--feature', 'f');
      await run('gate', 'resolve', 'gate1', '--approve', '--answer', 'ok', '--ticket', 't/01-x.md', '--feature', 'f');
      await run('gate', 'open', 'gate1', '--material', 'm.md', '--feature', 'g');
      broken = failing;
      await work(team);
    },
    {
      orca: {
        createRun: () => Promise.resolve(`run_${String(++runs)}`),
        tasks: (runId) => (runId === broken ? Promise.reject(new Error('orca broke')) : Promise.resolve([])),
      },
    },
  );
};

const listF = 'f (run_1):\nteam dispatch builder --ticket 01 --feature f\n';
const listG =
  'g (run_2):\nwait for the PO, then: team gate resolve gate1 --feature g --approve --answer "<answer>" --ticket <path/NN-slug.md>[:<blocked-by>,...] (one per ticket), or --reject --answer "<answer>"\n';

void test('every open Run, grouped by feature, each command with its --feature; one feature alone is as before', () =>
  twoRuns(async ({ team }) => {
    assert.deepEqual(await team('next', '--all'), { code: 0, out: listF + listG, err: '' });
    assert.equal((await team('next', '--feature', 'f')).out, 'team dispatch builder --ticket 01\n');
    const items = JSON.parse((await team('next', '--all', '--json')).out) as { feature: string; kind: string }[];
    assert.deepEqual(
      items.map(({ feature, kind }) => [feature, kind]),
      [
        ['f', 'build'],
        ['g', 'gate'],
      ],
    );
  }));

void test('a closed Run is not listed, and with no open Run there is nothing to do', () =>
  twoRuns(async ({ team }) => {
    const close = (feature: string) => team('close', '--feature', feature, '--override', 'close-before-gate2', '--because', 'abandoned');
    await close('f');
    assert.equal((await team('next', '--all')).out, listG);
    await close('g');
    assert.deepEqual(await team('next', '--all'), { code: 0, out: nothing, err: '' });
  }));

void test('a Run that cannot be read is reported and the others are still listed', () =>
  twoRuns(async ({ team }) => {
    const err = 'team: feature "g": orca broke\n  fix: team next --feature g\n';
    assert.deepEqual(await team('next', '--all'), { code: 1, out: listF, err });
  }, 'run_2'));

void test('--all with --feature is refused', () =>
  twoRuns(async ({ team }) => {
    const err = 'team: --all lists every open Run\n  fix: leave out --feature, or --all\n';
    assert.deepEqual(await team('next', '--all', '--feature', 'f'), { code: 1, out: '', err });
  }));
