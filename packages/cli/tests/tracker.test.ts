// `team tracker` and the `next` item, from argv: the Jizen writes a Run owes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onFeature, type Team } from './on-feature.ts';

const inProgress = 'status:01:in_progress';
const dispatched = 'task.dispatched' as const;
const creating = { config: { tracker: { createIn: 'proj_1' } } };
const linking = { config: { tracker: {} } };

const plan = ({ record }: Team) =>
  record({
    type: 'tickets.planned',
    data: {
      tickets: [
        { no: 1, slug: 'api', path: 't/01-api.md', blocked_by: [] },
        { no: 2, slug: 'ui', path: 't/02-ui.md', blocked_by: [1] },
      ],
    },
  });

const dispatch = ({ record }: Team) =>
  record({
    type: dispatched,
    data: { ticket: '01', role: 'builder', round: 1, attempt: 1, orca_task_id: 'task_1', dispatch_id: 'd_1', catalog: 'c', workspace: '/w' },
  });

const integrated = ({ record }: Team) => record({ type: 'ticket.integrated', data: { ticket: '01', commit: 'c', head: 'h' } });

const synced = async ({ record }: Team) =>
  (await record()).filter(({ type }) => type === 'tracker.synced').map(({ actor, data, idemKey }) => ({ actor, data, idemKey }));

const ops = async ({ team }: Team) => (JSON.parse((await team('tracker', 'pending', '--json')).out) as { op: string }[]).map(({ op }) => op);

void test('an unlinked ticket gets a create op, which names its file; done of it takes --task and links it', () =>
  onFeature(async (run) => {
    await plan(run);
    await dispatch(run);
    // Its status waits for the task.
    assert.deepEqual(await ops(run), ['create:01', 'create:02']);
    const { out } = await run.team('tracker', 'pending');
    const file = `${run.dir}/t/01-api.md`;
    assert.ok(
      out.startsWith(
        `create:01\n  create_task {"projectId":"proj_1","title":"<the title of ${file}>","description":"<what ${file} says, as Markdown>"}\n` +
          '  then: team tracker done create:01 --feature f --task <the id create_task returned>\n',
      ),
      out,
    );

    const before = await run.record();
    assert.deepEqual(await run.team('tracker', 'done', 'create:01'), {
      code: 1,
      out: '',
      err: 'team: create:01 needs the id of the task it made\n  fix: team tracker done create:01 --feature f --task <the id create_task returned>\n',
    });
    assert.deepEqual(await run.record(), before);
    assert.equal((await run.team('tracker', 'done', 'create:01', '--task', '   ')).code, 1);
    assert.deepEqual(await run.record(), before);
    assert.deepEqual(await ops(run), ['create:01', 'create:02']);

    assert.equal((await run.team('tracker', 'done', 'create:01', '--task', 'T1')).code, 0);
    assert.deepEqual(await synced(run), [{ actor: 'orchestrator', data: { op: 'create:01', task_id: 'T1' }, idemKey: 'tracker:f:create:01' }]);
    assert.deepEqual(await ops(run), [inProgress, 'create:02']);
  }, creating));

void test('only the latest wanted status is listed, and not again once recorded', () =>
  onFeature(async (run) => {
    await plan(run);
    assert.equal((await run.team('tracker', 'link', '1', 'T1')).code, 0);
    assert.deepEqual(await ops(run), []);
    await dispatch(run);
    assert.deepEqual(JSON.parse((await run.team('tracker', 'pending', '--json')).out), [
      {
        op: inProgress,
        ticket: '01',
        tool: 'update_task',
        args: { taskId: 'T1', status: 'in_progress' },
        done: 'team tracker done status:01:in_progress --feature f',
      },
    ]);
    await integrated(run);
    assert.deepEqual(await ops(run), ['status:01:awaiting_review', 'worklog:01:1']);
    assert.equal((await run.team('tracker', 'done', 'status:01:awaiting_review')).code, 0);
    assert.equal((await run.team('tracker', 'done', 'worklog:01:1', '--hours', '1')).code, 0);
    assert.deepEqual(await ops(run), []);
    assert.equal((await run.team('tracker', 'pending')).out, 'no tracker op is pending\n');
  }, linking));

void test('done refuses what is not pending, naming the pending ids', () =>
  onFeature(async (run) => {
    await plan(run);
    const refusedDone = async (argv: string[], err: string) => {
      const before = await run.record();
      assert.deepEqual(await run.team('tracker', 'done', ...argv), { code: 1, out: '', err });
      assert.deepEqual(await run.record(), before);
    };
    await refusedDone(['create:09'], 'team: create:09 is not pending\n  fix: pending: create:01, create:02\n');
    await run.team('tracker', 'link', '01', 'T1');
    await dispatch(run);
    await refusedDone(
      [inProgress, '--task', 'T2'],
      'team: status:01:in_progress takes no --task\n  fix: team tracker done status:01:in_progress --feature f\n',
    );
    await run.team('tracker', 'done', inProgress);
    await run.team('tracker', 'done', 'create:02', '--task', 'T2');
    await refusedDone([inProgress], 'team: status:01:in_progress is not pending\n  fix: nothing is pending: team tracker pending --feature f\n');
  }, creating));

void test('a status recorded for one task is owed again to the task that replaces it', () =>
  onFeature(async (run) => {
    await plan(run);
    await dispatch(run);
    const recordedFor = async (task: string) => {
      assert.equal((await run.team('tracker', 'link', '01', task)).code, 0);
      assert.deepEqual(await ops(run), [inProgress]);
      assert.match((await run.team('tracker', 'pending')).out, new RegExp(`"taskId":"${task}"`));
      assert.match((await run.team('tracker', 'done', inProgress)).out, /^recorded tracker\.synced/);
      assert.deepEqual(await ops(run), []);
    };
    await recordedFor('A');
    await recordedFor('B');
  }, linking));

void test('link: the latest task counts; a ticket outside the plan and an empty id are refused', () =>
  onFeature(async (run) => {
    await plan(run);
    await dispatch(run);
    const before = await run.record();
    assert.deepEqual(await run.team('tracker', 'link', '09', 'T9'), {
      code: 1,
      out: '',
      err: 'team: ticket 09 is not in the plan\n  fix: link one of: 01, 02\n',
    });
    assert.equal((await run.team('tracker', 'link', '01', '')).code, 1);
    assert.deepEqual(await run.record(), before);

    // One at a time: the commands share `process.exitCode`.
    await ['T1', 'T1', 'T2', 'T1'].reduce(async (done, task) => {
      await done;
      assert.equal((await run.team('tracker', 'link', '01', task)).code, 0);
    }, Promise.resolve());
    assert.deepEqual(
      (await synced(run)).map(({ data, idemKey }) => [data.task_id, idemKey]),
      [
        ['T1', 'tracker:f:link:01'],
        ['T2', 'tracker:f:link:01:1'],
        ['T1', 'tracker:f:link:01:2'],
      ],
    );
    assert.match((await run.team('tracker', 'pending')).out, /"taskId":"T1"/);
  }, linking));

void test('next points at the pending ops beside its other items', () =>
  onFeature(async (run) => {
    await plan(run);
    const { out } = await run.team('next');
    assert.match(out, /^tracker ops are pending: team tracker pending --feature f\n.*team gate open gate1 --feature f/);
    assert.match((await run.team('tracker', 'pending', '--feature', 'f')).out, /team tracker done create:01 --feature f --task </);
    assert.match((await run.team('next', '--all')).out, /team tracker pending --feature f\n/);
  }, creating));

void test('no tracker to write: no ops and no item', () =>
  onFeature(async (run) => {
    await plan(run);
    await dispatch(run);
    assert.equal((await run.team('tracker', 'pending', '--json')).out, '[]\n');
    assert.doesNotMatch((await run.team('next')).out, /tracker/);
  }));

const commit = '0123456789abcdef';

/** One Task of ticket 01 and its report; returns the report's comment op. */
async function reported({ record }: Team, role: string, verdict: string, extra: { round?: number; commit?: string } = {}): Promise<string> {
  const id = `task_${String((await record()).length)}`;
  const { round = 1, ...named } = extra;
  const events = await record(
    { type: dispatched, data: { ticket: '01', role, round, attempt: 1, orca_task_id: id, dispatch_id: `d_${id}`, catalog: 'c', workspace: '/w' } },
    { type: 'report.submitted', data: { orca_task_id: id, verdict, report_path: '/w/r.md', ...named } },
  );
  return `comment:${String(events.at(-1)?.seq)}`;
}

const comments = async (run: Team) => (await ops(run)).filter((op) => op.startsWith('comment:'));

void test('a final check verdict is a comment on the task, gone once done; a build or an inconclusive check is none', () =>
  onFeature(async (run) => {
    await plan(run);
    await run.team('tracker', 'link', '01', 'T1');
    await reported(run, 'builder', 'implemented', { commit });
    await reported(run, 'reviewer', 'inconclusive', { commit });
    assert.deepEqual(await comments(run), []);
    const changes = await reported(run, 'reviewer', 'changes requested', { commit });
    await reported(run, 'builder', 'implemented', { round: 2, commit });
    const passed = await reported(run, 'reviewer', 'pass', { round: 2 });
    assert.deepEqual(await comments(run), [changes, passed]);
    const listed = JSON.parse((await run.team('tracker', 'pending', '--json')).out) as { op: string; tool: string; args: unknown }[];
    assert.deepEqual(
      listed.filter(({ op }) => op.startsWith('comment:')).map(({ tool, args }) => ({ tool, args })),
      [
        { tool: 'add_task_comment', args: { taskId: 'T1', text: 'reviewer r1: changes requested · commit 0123456' } },
        // No commit given: none is named.
        { tool: 'add_task_comment', args: { taskId: 'T1', text: 'reviewer r2: pass' } },
      ],
    );

    assert.equal((await run.team('tracker', 'done', changes)).code, 0);
    assert.deepEqual(await comments(run), [passed]);
    // A new task takes the status again, not the comments already made.
    await run.team('tracker', 'link', '01', 'T2');
    assert.deepEqual(await comments(run), [passed]);
  }, linking));

void test('a comment waits until the ticket has a task', () =>
  onFeature(async (run) => {
    await plan(run);
    const op = await reported(run, 'reviewer', 'pass', { commit });
    assert.deepEqual(await comments(run), []);
    await run.team('tracker', 'link', '01', 'T1');
    assert.deepEqual(await comments(run), [op]);
  }, linking));

void test('a late report of a replaced attempt is a comment too, and leaves the replacement in charge', () =>
  onFeature(async (run) => {
    await plan(run);
    await run.team('tracker', 'link', '01', 'T1');
    const attempt = (n: number) => ({
      type: dispatched,
      data: {
        ticket: '01',
        role: 'reviewer',
        round: 1,
        attempt: n,
        orca_task_id: `task_${String(n)}`,
        dispatch_id: `d_${String(n)}`,
        catalog: 'c',
        workspace: '/w',
      },
    });
    const report = { type: 'report.submitted' as const, data: { orca_task_id: 'task_1', verdict: 'changes requested', report_path: '/w/r.md' } };
    const events = await run.record(attempt(1), attempt(2), report);
    assert.deepEqual(await comments(run), [`comment:${String(events.at(-1)?.seq)}`]);
    assert.match((await run.team('tracker', 'pending')).out, /"text":"reviewer r1: changes requested"/);
    assert.match((await run.team('status')).out, /: reviewing\n/);
  }, linking));

void test('a comment of a ticket a later plan dropped stays owed, and is acknowledged once', () =>
  onFeature(async (run) => {
    await plan(run);
    await run.team('tracker', 'link', '01', 'T1');
    const op = await reported(run, 'reviewer', 'pass');
    await run.record({ type: 'tickets.planned', data: { tickets: [{ no: 2, slug: 'ui', path: 't/02-ui.md', blocked_by: [] }] } });
    assert.deepEqual(await comments(run), [op]);
    assert.equal((await run.team('tracker', 'done', op)).code, 0);
    assert.deepEqual(await comments(run), []);
    assert.equal((await run.team('tracker', 'done', op)).code, 1);
  }, linking));

void test('a refused done names its own Run in the fix, and keeps a value as one shell word', () =>
  onFeature(async (run) => {
    const other = ['--feature', 'other'];
    await plan(run);
    await run.team('init', 'other', '--objective', 'o');
    await run.team('gate', 'open', 'gate1', '--material', 'm.md', ...other);
    await run.team('gate', 'resolve', 'gate1', '--approve', '--answer', 'ok', '--ticket', 't/01-api.md', ...other);
    const pendingOf = async (...argv: string[]) => (await run.team('tracker', 'pending', ...argv)).out;

    const spaced = await run.team('tracker', 'done', 'create:01', ...other, '--task', 'Task ID', '--hours', '1');
    assert.ok(spaced.err.endsWith("  fix: team tracker done create:01 --feature other --task 'Task ID'\n"), spaced.err);
    const unknown = await run.team('tracker', 'done', 'create:09', ...other);
    assert.ok(unknown.err.endsWith('  fix: pending: create:01\n'), unknown.err);

    const { err } = await run.team('tracker', 'done', 'create:01', ...other, '--task', 'K', '--hours', '1');
    const fix = err.slice(err.indexOf('fix: ') + 5, -1);
    assert.equal((await run.team(...fix.split(' ').slice(1))).code, 0, fix);
    assert.equal(await pendingOf(...other), 'no tracker op is pending\n');
    assert.match(await pendingOf(), /^create:01\n/);
    const none = await run.team('tracker', 'done', 'create:01', ...other);
    assert.ok(none.err.endsWith('  fix: nothing is pending: team tracker pending --feature other\n'), none.err);
  }, creating));
