// The work log each integration owes: agent time from the events, hours from the PO.
import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { onFeature, type Team } from './on-feature.ts';

const linking = { config: { tracker: {} } };
const firstLog = 'worklog:01:1';
const hoursFlag = '--hours';

/** Records one event at `hh:mm` UTC of 2026-03-10. */
const at = (t: TestContext, { record }: Team) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-10T00:00:00Z') });
  return async (time: string, type: 'task.dispatched' | 'report.submitted' | 'ticket.integrated', data: Record<string, unknown>) => {
    t.mock.timers.setTime(Date.parse(`2026-03-10T${time}:00Z`));
    await record({ type, data });
  };
};

type Recorder = ReturnType<typeof at>;

const dispatch = (put: Recorder, time: string, id: string, role: string, round: number) =>
  put(time, 'task.dispatched', { ticket: '01', role, round, attempt: 1, orca_task_id: id, dispatch_id: `d_${id}`, catalog: 'c', workspace: '/w' });
const report = (put: Recorder, time: string, id: string, verdict: string) =>
  put(time, 'report.submitted', { orca_task_id: id, verdict, report_path: '/w/r.md' });
const integrate = (put: Recorder, time: string) => put(time, 'ticket.integrated', { ticket: '01', commit: 'c', head: 'h' });

const plan = ({ record }: Team) => record({ type: 'tickets.planned', data: { tickets: [{ no: 1, slug: 'api', path: 't/01-api.md', blocked_by: [] }] } });

type Listed = { op: string; tool: string; args: unknown; agentTime?: unknown; done: string };
const logs = async ({ team }: Team) => (JSON.parse((await team('tracker', 'pending', '--json')).out) as Listed[]).filter(({ tool }) => tool === 'log_work');

/** Ticket 01: 30 min of building, 10 of review, one worker that never reported; integrated 20:00 UTC. */
async function firstRound(put: Recorder): Promise<void> {
  await dispatch(put, '10:00', 't1', 'builder', 1);
  await report(put, '10:30', 't1', 'implemented');
  await dispatch(put, '10:35', 'lost', 'reviewer', 1);
  await dispatch(put, '10:40', 't2', 'reviewer', 1);
  await report(put, '10:50', 't2', 'pass');
  await integrate(put, '20:00');
}

void test('an integration owes a work log with the agent time of the ticket; a later one only the time since', (t) =>
  onFeature(async (run) => {
    await plan(run);
    await run.team('tracker', 'link', '01', 'T1');
    const put = at(t, run);
    await firstRound(put);
    const first = {
      op: firstLog,
      ticket: '01',
      tool: 'log_work',
      args: { taskId: 'T1', workDate: new Date('2026-03-10T20:00:00Z').toLocaleDateString('sv-SE'), hours: '<the hours the PO chose>' },
      agentTime: {
        hours: 0.75,
        split: [
          { role: 'builder', round: 1, hours: 0.5 },
          { role: 'reviewer', round: 1, hours: 0.17 },
        ],
        skipped: 1,
      },
      done: `team tracker done ${firstLog} --feature f --hours <the hours the PO chose>`,
    };
    assert.deepEqual(await logs(run), [first]);
    const { out } = await run.team('tracker', 'pending');
    assert.ok(out.includes(`${firstLog}\n  agent time 0.75 h: builder r1 0.5, reviewer r1 0.17; 1 dispatch without a report not counted\n  log_work {`), out);

    await dispatch(put, '21:00', 't3', 'builder', 2);
    await report(put, '21:05', 't3', 'implemented');
    await integrate(put, '21:10');
    assert.deepEqual(
      (await logs(run)).map(({ op, agentTime }) => [op, agentTime]),
      [
        [firstLog, first.agentTime],
        ['worklog:01:2', { hours: 0.25, split: [{ role: 'builder', round: 2, hours: 0.08 }], skipped: 0 }],
      ],
    );
  }, linking));

void test('done of a work log takes the hours the PO chose, in (0, 24], and records them', (t) =>
  onFeature(async (run) => {
    await plan(run);
    const put = at(t, run);
    await firstRound(put);
    // No task yet: it waits.
    assert.deepEqual(await logs(run), []);
    await run.team('tracker', 'link', '01', 'T1');

    const before = await run.record();
    const fix = `  fix: team tracker done ${firstLog} --feature f --hours <the hours the PO chose>\n`;
    assert.deepEqual(await run.team('tracker', 'done', firstLog), { code: 1, out: '', err: `team: ${firstLog} needs the hours to log\n${fix}` });
    // One at a time: the commands share `process.exitCode`.
    await ['0', '-1', '24.5', 'two', ''].reduce(async (done, hours) => {
      await done;
      // The parser itself turns down an empty value.
      assert.notEqual((await run.team('tracker', 'done', firstLog, `${hoursFlag}=${hours}`)).code, 0, hours);
    }, Promise.resolve());
    assert.match((await run.team('tracker', 'done', 'status:01:awaiting_review', hoursFlag, '1')).err, /takes no --hours/);
    assert.deepEqual(await run.record(), before);

    assert.equal((await run.team('tracker', 'done', firstLog, hoursFlag, '24')).code, 0);
    assert.deepEqual((await run.record()).at(-1)?.data, { op: firstLog, hours: 24 });
    assert.deepEqual(await logs(run), []);
    // Logged: another task does not take it again.
    await run.team('tracker', 'link', '01', 'T2');
    assert.deepEqual(await logs(run), []);
  }, linking));

void test('a flag too many is refused with a command that works, for a work log and for a create op', (t) =>
  onFeature(
    async (run) => {
      await plan(run);
      const put = at(t, run);
      await run.team('tracker', 'link', '01', 'T1');
      await firstRound(put);
      await run.record({ type: 'tickets.planned', data: { tickets: [{ no: 2, slug: 'ui', path: 't/02-ui.md', blocked_by: [] }] } });
      /** Refused and nothing recorded, then the command of the fix succeeds. */
      const recovers = async (argv: string[], fix: string) => {
        const before = await run.record();
        const refused = await run.team('tracker', 'done', ...argv);
        assert.equal(refused.code, 1);
        assert.ok(refused.err.endsWith(`  fix: ${fix}\n`), refused.err);
        assert.deepEqual(await run.record(), before);
        assert.equal((await run.team(...fix.split(' ').slice(1))).code, 0, fix);
      };
      await recovers([firstLog, hoursFlag, '2', '--task', 'W'], `team tracker done ${firstLog} --feature f --hours 2`);
      await recovers(['create:02', '--task', 'K', hoursFlag, '1'], 'team tracker done create:02 --feature f --task K');
    },
    { config: { tracker: { createIn: 'p' } } },
  ));

void test('hours finer than Jizen takes are refused and the work log stays owed', (t) =>
  onFeature(async (run) => {
    await plan(run);
    await run.team('tracker', 'link', '01', 'T1');
    await firstRound(at(t, run));
    const before = await run.record();
    assert.match((await run.team('tracker', 'done', firstLog, hoursFlag, '0.001')).err, /at most 2 decimals/);
    assert.match((await run.team('tracker', 'done', firstLog, hoursFlag, '1.255')).err, /at most 2 decimals/);
    assert.deepEqual(await run.record(), before);
    assert.equal((await run.team('tracker', 'done', firstLog, hoursFlag, '0.57')).code, 0);
  }, linking));
