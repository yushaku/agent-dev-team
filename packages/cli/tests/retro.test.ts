// `team retro add` and `team retro list`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onFeature, type Team } from './on-feature.ts';

const recorded = 'retro.finding';

type Finding = { scope?: string; key?: string; problem?: string; evidence?: string; proposal?: string };

const add = (team: Team['team'], finding: Finding = {}, ...rest: string[]) => {
  const { scope = 'team', key = 'slow-gate', problem = 'p', evidence = 'e', proposal = 'x' } = finding;
  return team('retro', 'add', '--scope', scope, '--key', key, '--problem', problem, '--evidence', evidence, '--proposal', proposal, ...rest);
};

void test('add records retro.finding for the Run; the same finding again is not counted twice', () =>
  onFeature(async ({ team, record }) => {
    assert.equal((await add(team)).code, 0);
    assert.match((await add(team)).out, /already recorded: retro\.finding/);
    const found = (await record()).filter(({ type }) => type === recorded);
    assert.deepEqual(
      found.map(({ runId, data }) => ({ runId, data })),
      [{ runId: 'run_1', data: { scope: 'team', key: 'slow-gate', problem: 'p', evidence: 'e', proposal: 'x' } }],
    );
  }));

void test('add refuses a bad scope, a key that is no slug, an empty text and an unknown feature; nothing is recorded', () =>
  onFeature(async ({ team, record }) => {
    const refusals: [Finding, RegExp, ...string[]][] = [
      [{ scope: 'all' }, /no scope "all"/],
      [{ key: 'Slow Gate' }, /key "Slow Gate" is not a slug/],
      [{ problem: ' ' }, /--problem is empty/],
      [{ evidence: '' }, /--evidence is empty/],
      [{ proposal: '' }, /--proposal is empty/],
      [{}, /feature "nope" has no Run/, '--feature', 'nope'],
    ];
    // One at a time: the command line reports through process.exitCode.
    await refusals.reduce(async (before, [finding, message, ...rest]) => {
      await before;
      const refused = await add(team, finding, ...rest);
      assert.equal(refused.code, 1);
      assert.match(refused.err, message);
    }, Promise.resolve());
    assert.equal((await record()).filter(({ type }) => type === recorded).length, 0);
  }));

void test('add reaches a closed Run', () =>
  onFeature(async ({ team, record }) => {
    assert.equal((await team('close', '--override', 'close-before-gate2', '--because', 'abandoned')).code, 0);
    const added = await add(team, {}, '--feature', 'f');
    assert.equal(added.code, 0, added.err);
    assert.equal((await record()).at(-1)?.type, recorded);
  }));

void test("list groups by key with a count, most frequent first; --all adds every feature's", () => {
  let runs = 0;
  return onFeature(
    async ({ team }) => {
      assert.equal((await team('init', 'g', '--objective', 'o')).code, 0);
      await add(team, { key: 'alone' });
      await add(team, { key: 'twice', scope: 'project', problem: 'first' });
      await add(team, { key: 'twice', problem: 'second' });
      await add(team, { key: 'alone', problem: 'from g' }, '--feature', 'g');
      await add(team, { key: 'only-g' }, '--feature', 'g');

      const own = await team('retro', 'list');
      assert.equal(
        own.out,
        'twice (2)\n  f [project] first\n    evidence: e\n    proposal: x\n  f [team] second\n    evidence: e\n    proposal: x\n' +
          'alone (1)\n  f [team] p\n    evidence: e\n    proposal: x\n',
      );
      const all = JSON.parse((await team('retro', 'list', '--all', '--json')).out) as {
        key: string;
        count: number;
        findings: { feature: string; problem: string }[];
      }[];
      assert.deepEqual(
        all.map(({ key, count, findings }) => [key, count, findings.map(({ feature }) => feature)]),
        [
          ['alone', 2, ['f', 'g']],
          ['twice', 2, ['f', 'f']],
          ['only-g', 1, ['g']],
        ],
      );
    },
    { orca: { createRun: () => Promise.resolve(`run_${String(++runs)}`) } },
  );
});

void test('list without findings says so; it refuses an unknown feature and --all with --feature', () =>
  onFeature(async ({ team }) => {
    assert.deepEqual(await team('retro', 'list'), { code: 0, out: 'no findings\n', err: '' });
    const unknown = await team('retro', 'list', '--feature', 'nope');
    assert.equal(unknown.code, 1);
    assert.match(unknown.err, /feature "nope" has no Run/);
    const both = await team('retro', 'list', '--all', '--feature', 'f');
    assert.equal(both.code, 1);
    assert.match(both.err, /--all lists every feature/);
  }));
