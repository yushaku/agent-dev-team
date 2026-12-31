// `team submit` from argv to the recorded report and the worker_done that wakes the Orchestrator.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ProjectConfig } from '../domain/config.ts';
import type { WorkerDone } from '../domain/plan.ts';
import type { Git } from '../ports/git.ts';
import { onFeature, type Result, type Team } from './on-feature.ts';

const firstTask = 'task-builder-1';
const roles: ProjectConfig['roles'] = {
  builder: { tier: 'work', skill: 'team-builder' },
  reviewer: { tier: 'top', skill: 'team-reviewer', reviews: 'builder' },
  qc: { tier: 'fast', skill: 'qc', reviews: 'builder' },
  docs: { tier: 'fast', skill: 'team-docs' },
};

type Run = Team & {
  /** What Orca got; a send that failed is not in it. */
  readonly sent: WorkerDone[];
  /** Makes every send fail until called with false. */
  readonly breakOrca: (broken: boolean) => void;
  readonly dispatched: (role: string, attempt?: number) => Promise<unknown>;
  readonly submit: (role: string, verdict: string, ...flags: string[]) => Promise<Result>;
};

/** `r.md` exists in the worktree; no Task is out yet. */
const onRun = (work: (run: Run) => Promise<void>, config: Partial<ProjectConfig> = {}, git: Partial<Git> = {}): Promise<void> => {
  const sent: WorkerDone[] = [];
  let broken = false;
  const workerDone = (done: WorkerDone) => {
    if (broken) {
      return Promise.reject(new Error('orca send failed: no runtime\n{\n  "ok": false\n}'));
    }
    sent.push(done);
    return Promise.resolve();
  };
  return onFeature(
    async (team) => {
      await writeFile(join(team.dir, 'r.md'), 'report');
      await work({
        ...team,
        sent,
        breakOrca: (now) => {
          broken = now;
        },
        dispatched: (role, attempt = 1) => {
          const id = `${role}-${String(attempt)}`;
          const data = { ticket: '01', role, round: 1, attempt, orca_task_id: `task-${id}`, dispatch_id: `ctx-${id}`, catalog: 'c', workspace: '/w' };
          return team.record({ type: 'task.dispatched', data });
        },
        submit: (role, verdict, ...flags) =>
          team.team('submit', '--ticket', '1', '--role', role, '--round', '1', '--attempt', '1', '--verdict', verdict, '--report', 'r.md', ...flags),
      });
    },
    { config: { roles, ...config }, orca: { workerDone }, git },
  );
};

const reports = async ({ record }: Run) => (await record()).filter(({ type }) => type === 'report.submitted');

void test('records the report, then wakes the Orchestrator', () =>
  onRun(async (run) => {
    await run.dispatched('builder');
    assert.deepEqual(await run.submit('builder', 'implemented', '--commit', 'c1'), {
      code: 0,
      out: 'recorded report.submitted #3\nnext: done; end your turn\n',
      err: '',
    });
    const reportPath = join(run.dir, 'r.md');
    const [event] = await reports(run);
    assert.deepEqual([event.actor, event.idemKey, event.runId], ['worker', 'report:task-builder-1', 'run_1']);
    assert.deepEqual(event.data, {
      ticket: '01',
      role: 'builder',
      round: 1,
      orca_task_id: firstTask,
      verdict: 'implemented',
      report_path: reportPath,
      commit: 'full-c1',
    });
    assert.deepEqual(run.sent, [
      {
        taskId: firstTask,
        dispatchId: 'ctx-builder-1',
        outcome: 'succeeded',
        reportPath,
        subject: '01 builder r1: implemented',
        body: `Verdict: implemented\nReport: ${reportPath}\n`,
      },
    ]);
  }));

void test('a pass without the commit it passes is refused', () =>
  onRun(async (run) => {
    await run.dispatched('reviewer');
    const { code, err } = await run.submit('reviewer', 'pass');
    assert.equal(code, 1);
    assert.match(err, /a pass of ticket 01 names the commit it passes\n {2}fix: add --commit/);
    assert.deepEqual(await reports(run), []);
  }));

void test('a Git failure after the append keeps the hooks and the worker_done', () => {
  let reads = Number.NEGATIVE_INFINITY;
  return onRun(
    async (run) => {
      const hook = join(run.dir, 'hook');
      await writeFile(hook, '#!/bin/sh\ncat > hooked.json\n', { mode: 0o755 });
      await run.dispatched('builder');
      // The snapshot's read passes; every read after the append fails.
      reads = 0;
      const { code, out, err } = await run.submit('builder', 'implemented');
      assert.equal(code, 0, err);
      assert.match(err, /recorded, but Git could not be read after it: git broke\n {2}fix: team next --feature f\n/);
      assert.match(out, /^recorded report\.submitted #\d+\nnext: done; end your turn\n$/);
      assert.match(await readFile(join(run.dir, 'hooked.json'), 'utf8'), /report\.submitted/);
      assert.equal(run.sent.length, 1);
    },
    { hooks: { 'report.submitted': ['./hook'] } },
    { findBranch: () => (++reads > 1 ? Promise.reject(new Error('git broke')) : Promise.resolve({ head: 'full-feature' })) },
  );
});

void test('each role has its verdicts, and only failed is a failed outcome', async () => {
  const outcomes = {
    builder: { implemented: 'succeeded', partial: 'succeeded', blocked: 'succeeded', failed: 'failed' },
    docs: { implemented: 'succeeded' },
    reviewer: { pass: 'succeeded', 'changes requested': 'succeeded', inconclusive: 'succeeded' },
    qc: { pass: 'succeeded' },
  };
  const cases = Object.entries(outcomes).flatMap(([role, verdicts]) => Object.entries(verdicts).map(([verdict, outcome]) => ({ role, verdict, outcome })));
  await cases.reduce(async (previous, { role, verdict, outcome }) => {
    await previous;
    await onRun(async (run) => {
      await run.dispatched(role);
      const flags = verdict === 'pass' ? ['--commit', 'c1'] : [];
      const { code } = await run.submit(role, verdict, ...flags);
      assert.deepEqual([code, run.sent[0].outcome], [0, outcome], `${role}: ${verdict}`);
      assert.equal('commit' in (await reports(run))[0].data, flags.length > 0);
    });
  }, Promise.resolve());
});

const refusals: readonly (readonly [string, string[], RegExp])[] = [
  [
    'no Task for the role',
    ['--role', 'reviewer', '--verdict', 'pass'],
    /no Task for ticket 01 and role "reviewer" in round 1, attempt 1\n {2}fix: check --feature, --ticket, --role/,
  ],
  ['no Task for the ticket', ['--ticket', '02'], /no Task for ticket 02/],
  ['an attempt never dispatched', ['--attempt', '2'], /in round 1, attempt 2\n/],
  ['a feature without a Run', ['--feature', 'other'], /feature "other" has no Run\n {2}fix: team init other --objective/],
  [
    "another role's verdict",
    ['--verdict', 'pass'],
    /"pass" is not a verdict of builder\n {2}fix: --verdict with one of: implemented, partial, blocked, failed\n/,
  ],
  ['no report file', ['--report', 'none.md'], /no report file at \/.*\/none\.md\n {2}fix: write the report first/],
  ['a directory as the report', ['--report', 'sub'], /no report file at/],
  ['an unknown commit', ['--commit', 'none'], /--commit "none" is not a commit in this repository\n {2}fix: /],
];
for (const [name, flags, message] of refusals) {
  void test(`refused, nothing recorded or sent: ${name}`, () =>
    onRun(async (run) => {
      await mkdir(join(run.dir, 'sub'));
      await run.dispatched('builder');
      const given = { '--ticket': '01', '--role': 'builder', '--round': '1', '--attempt': '1', '--verdict': 'implemented', '--report': 'r.md' };
      const changed = Object.fromEntries(flags.flatMap((flag, index) => (index % 2 === 0 ? [[flag, flags[index + 1]]] : [])));
      const { code, err } = await run.team('submit', ...Object.entries({ ...given, ...changed }).flat());
      assert.equal(code, 1);
      assert.match(err, message);
      assert.deepEqual([await reports(run), run.sent], [[], []]);
    }));
}

void test("a reviewer's verdicts are listed as a shell takes them", () =>
  onRun(async (run) => {
    await run.dispatched('reviewer');
    assert.match((await run.submit('reviewer', 'implemented')).err, /one of: pass, 'changes requested', inconclusive\n/);
  }));

void test('a failed send keeps the report; the same submit sends it without recording or running hooks again', () =>
  onRun(
    async (run) => {
      await run.dispatched('builder');
      run.breakOrca(true);
      const failed = await run.submit('builder', 'implemented');
      assert.equal(failed.code, 1);
      // The hook ran on the first call; a missing script reports itself.
      const [hook, ...rest] = failed.err.split('\n');
      assert.match(hook, /hook no-such-script on report\.submitted failed/);
      assert.deepEqual(rest, ['team: worker_done not sent (orca send failed: no runtime { "ok": false }); rerun the same team submit', '']);
      assert.equal(failed.out, 'recorded report.submitted #3\n');

      run.breakOrca(false);
      const again = { code: 0, out: 'already recorded: report.submitted #3\nnext: done; end your turn\n', err: '' };
      assert.deepEqual(await run.submit('builder', 'implemented'), again);
      assert.equal(run.sent.length, 1);
      assert.deepEqual(await run.submit('builder', 'implemented'), again);
      assert.equal(run.sent.length, 2);
      assert.equal((await reports(run)).length, 1);
    },
    { hooks: { 'report.submitted': ['no-such-script'] } },
  ));

void test('a Task takes one report: another one is refused, not sent', () =>
  onRun(async (run) => {
    await run.dispatched('builder');
    await run.submit('builder', 'partial');
    const others = [await run.submit('builder', 'implemented'), await run.submit('builder', 'partial', '--commit', 'c1')];
    for (const { code, err } of others) {
      assert.equal(code, 1);
      assert.match(err, /task-builder-1 \(ticket 01, builder\) already has another report: partial, /);
    }
    assert.equal(run.sent.length, 1);
    assert.equal((await reports(run)).length, 1);
  }));

void test('a late report of a replaced attempt settles its own Task, never the replacement', () =>
  onRun(async (run) => {
    await run.dispatched('builder', 1);
    await run.dispatched('builder', 2);
    assert.equal((await run.submit('builder', 'implemented')).code, 0);
    assert.deepEqual(
      (await reports(run)).map(({ data }) => data.orca_task_id),
      [firstTask],
    );
    assert.deepEqual(
      run.sent.map(({ dispatchId }) => dispatchId),
      ['ctx-builder-1'],
    );
    assert.match((await run.team('next')).out, /^(?![^]*dispatch reviewer)/);
    const second = ['--ticket', '01', '--role', 'builder', '--round', '1', '--attempt', '2', '--verdict', 'partial', '--report', 'r.md'];
    assert.equal((await run.team('submit', ...second)).code, 0);
    assert.equal(run.sent[1].dispatchId, 'ctx-builder-2');
  }));
