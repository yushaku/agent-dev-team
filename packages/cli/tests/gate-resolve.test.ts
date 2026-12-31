// `team gate resolve` from argv to the recorded events, on a real store with a fake Orca and Git.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { isFile } from '../adapters/files.ts';
import type { OrcaWorker } from '../domain/snapshot.ts';
import { onFeature, type Result, type Team } from './on-feature.ts';

const api = '.scratch/tickets/01-api.md';
const ui = '.scratch/tickets/02-ui.md';
const flags = (tickets: string[]) => tickets.flatMap((ticket) => ['--ticket', ticket]);
const open = ({ team }: Team, gate: string) => team('gate', 'open', gate, '--material', 'm.md');
const resolve = ({ team }: Team, gate: string, ...args: string[]) => team('gate', 'resolve', gate, '--answer', 'ok', ...args);
async function approvePlan(run: Team, ...tickets: string[]): Promise<Result> {
  await open(run, 'gate1');
  return resolve(run, 'gate1', '--approve', ...flags(tickets));
}
const out = (ticket: string, role = 'builder') =>
  ({
    type: 'task.dispatched',
    data: { ticket, role, round: 1, attempt: 1, orca_task_id: `${role}-${ticket}`, dispatch_id: 'd', catalog: 'c' },
  }) as const;
const back = (ticket: string, role: string, verdict: string) =>
  ({ type: 'report.submitted', data: { orca_task_id: `${role}-${ticket}`, verdict, report_path: 'r.md' } }) as const;
const pass = (ticket: string) => [out(ticket), back(ticket, 'builder', 'implemented'), out(ticket, 'reviewer'), back(ticket, 'reviewer', 'pass')];

async function stage({ team }: Team): Promise<string> {
  return (JSON.parse((await team('status', '--json')).out) as { stage: string }).stage;
}

void test('approving gate1 records the answer and the tickets of the flags', () =>
  onFeature(async (run) => {
    const done = await approvePlan(run, `${ui}:01`, api, '10-docs.md:1,02');
    assert.deepEqual(done, {
      code: 0,
      out: 'recorded gate.resolved #3\nrecorded tickets.planned #4\nteam dispatch builder --ticket 01 --feature f\n',
      err: '',
    });
    const [, opened, resolved, planned] = await run.record();
    assert.deepEqual(resolved.data, { gate: 'gate1', answer: 'ok', approved: true });
    assert.equal(resolved.actor, 'po');
    assert.equal(planned.idemKey, `tickets:f:${String(opened.seq)}`);
    assert.deepEqual(planned.data.tickets, [
      { no: 2, slug: 'ui', path: ui, blocked_by: [1] },
      { no: 1, slug: 'api', path: api, blocked_by: [] },
      { no: 10, slug: 'docs', path: '10-docs.md', blocked_by: [1, 2] },
    ]);
    assert.equal(await stage(run), 'building');
  }));

void test('a ticket path starts at the current directory, and is recorded from the main checkout', () =>
  onFeature(
    async (run) => {
      const issues = join(run.dir, 'issues');
      await mkdir(issues);
      await writeFile(join(issues, '01-api.md'), '');
      await open(run, 'gate1');
      const missing = await resolve(run, 'gate1', '--approve', ...flags(['01-api.md']));
      assert.equal(missing.code, 1);
      assert.equal(
        missing.err,
        `team: no ticket file at ${join(run.dir, '01-api.md')}\n  fix: correct --ticket; a relative path starts at the current directory\n`,
      );
      assert.equal((await run.record()).length, 2);
      const done = await run.teamIn(issues, 'gate', 'resolve', 'gate1', '--answer', 'ok', '--approve', '--ticket', '01-api.md');
      assert.equal(done.code, 0, done.err);
      assert.deepEqual((await run.record()).at(-1)?.data.tickets, [{ no: 1, slug: 'api', path: 'issues/01-api.md', blocked_by: [] }]);
    },
    { isFile },
  ));

void test('a ticket file outside the main checkout is recorded by its absolute path', () =>
  onFeature(async (run) => {
    await approvePlan(run, '/elsewhere/01-api.md', '/elsewhere/02-ui.md:01');
    assert.deepEqual((await run.record()).at(-1)?.data.tickets, [
      { no: 1, slug: 'api', path: '/elsewhere/01-api.md', blocked_by: [] },
      { no: 2, slug: 'ui', path: '/elsewhere/02-ui.md', blocked_by: [1] },
    ]);
  }));

void test('rejecting gate1 records no tickets and goes back to planning', () =>
  onFeature(async (run) => {
    await open(run, 'gate1');
    const done = await resolve(run, 'gate1', '--reject');
    assert.equal(
      done.out,
      "recorded gate.resolved #3\nrevise the spec for the PO's answer (team log --feature f), then: team gate open gate1 --feature f --material <spec>\n",
    );
    assert.deepEqual((await run.record()).at(-1)?.data, { gate: 'gate1', answer: 'ok', approved: false });
    assert.equal(await stage(run), 'planning');
  }));

void test('gate2: approved closes, rejected is for the Orchestrator to decide', () =>
  onFeature(async (run) => {
    await approvePlan(run, api);
    await run.record(...pass('01'));
    await open(run, 'gate2');
    const rejected = await resolve(run, 'gate2', '--reject');
    assert.match(rejected.out, /decide on the PO's answer to gate2 .*team dispatch builder --ticket <no> --feature f.*team gate open gate1 --feature f/);
    assert.equal(await stage(run), 'judgement');
    await open(run, 'gate2');
    assert.match((await resolve(run, 'gate2', '--approve')).out, /team close --feature f\n$/);
    assert.equal(await stage(run), 'closing');
  }));

const refusals: readonly (readonly [string, string, string[], RegExp])[] = [
  ['no decision', 'gate1', flags([api]), /decision is missing\n {2}fix: pass one of --approve or --reject/],
  ['both decisions', 'gate1', ['--approve', '--reject', ...flags([api])], /exclude each other\n {2}fix: pass one of/],
  ['gate1 approved without tickets', 'gate1', ['--approve'], /needs the tickets of the plan\n {2}fix: add --ticket/],
  ['tickets on a rejection', 'gate1', ['--reject', ...flags([api])], /does not go with a rejection\n {2}fix: leave out --ticket/],
  ['tickets on gate2', 'gate2', ['--approve', ...flags([api])], /does not go with gate2\n {2}fix: leave out --ticket/],
  [
    'a file name without a number',
    'gate1',
    ['--approve', ...flags(['tickets/ui.md'])],
    /"tickets\/ui\.md" does not name a NN-slug\.md file\n {2}fix: --ticket/,
  ],
  ['a number in the directory only', 'gate1', ['--approve', ...flags(['02-x/ui.md'])], /does not name a NN-slug\.md file/],
  ['a duplicate number', 'gate1', ['--approve', ...flags([api, '01-ui.md'])], /ticket 01 is given twice: .*01-api\.md and .*01-ui\.md\n {2}fix: give each/],
  ['a blocker outside the plan', 'gate1', ['--approve', ...flags([api, `${ui}:01,03`])], /ticket 02 is blocked by.*\n {2}fix: .*use numbers from: 01, 02/],
  ['a blocker that is no number', 'gate1', ['--approve', ...flags([api, `${ui}:api`])], /ticket 02 is blocked by.*not in the plan/],
  ['a colon without a blocker', 'gate1', ['--approve', ...flags([`${api}:`])], /ticket 01 is blocked by.*not in the plan/],
];

for (const [name, gate, args, message] of refusals) {
  void test(`refused, nothing recorded: ${name}`, () =>
    onFeature(async (run) => {
      await open(run, 'gate1');
      await open(run, 'gate2');
      const { code, err } = await resolve(run, gate, ...args);
      assert.equal(code, 1);
      assert.match(err, message);
      assert.equal((await run.record()).length, 3);
    }));
}

void test('refused: a gate that is not open, never opened, answered or unknown', () =>
  onFeature(async (run) => {
    const notOpen = (gate: string) => ({
      code: 1,
      out: '',
      err: `team: ${gate} is not open\n  fix: open it first: team gate open <gate1 or gate2> --feature f --material <path>\n`,
    });
    assert.deepEqual(await resolve(run, 'gate1', '--reject'), notOpen('gate1'));
    assert.deepEqual(await resolve(run, 'gate3', '--reject'), notOpen('gate3'));
    await approvePlan(run, api);
    assert.deepEqual(await resolve(run, 'gate1', '--approve', ...flags([api])), notOpen('gate1'));
  }));

void test('a reopened gate1 replaces the plan', () =>
  onFeature(async (run) => {
    await approvePlan(run, api, `${ui}:01`);
    await run.record(...pass('01'));
    const { code, out: printed, err } = await approvePlan(run, api, '03-docs.md:01');
    assert.deepEqual({ code, err }, { code: 0, err: '' });
    assert.match(printed, /recorded tickets\.planned .*\nteam dispatch builder --ticket 03 --feature f\n$/);
  }));

const dropped = /\[plan-drops-ticket-in-flight\] the new plan drops a ticket a worker still has: 02 \(builder builder-02\)\n {2}fix: keep it/;

void test('a plan that drops a ticket in flight warns and is recorded', () =>
  onFeature(async (run) => {
    await approvePlan(run, api, ui);
    await run.record(out('02'));
    assert.equal((await approvePlan(run, api, ui)).err, '');
    const { code, err } = await approvePlan(run, api);
    assert.equal(code, 0);
    assert.match(err, dropped);
    assert.equal((await run.record()).at(-1)?.type, 'tickets.planned');
  }));

void test('a project can deny that plan, and --override passes it with the reason recorded', () =>
  onFeature(
    async (run) => {
      await approvePlan(run, api, ui);
      await run.record(out('02'));
      const denied = await approvePlan(run, api);
      assert.equal(denied.code, 1);
      assert.match(denied.err, /or --override plan-drops-ticket-in-flight --because/);
      const passed = await resolve(run, 'gate1', '--approve', ...flags([api]), '--override', 'plan-drops-ticket-in-flight', '--because', 'cut');
      assert.equal(passed.code, 0);
      assert.deepEqual((await run.record()).at(-1)?.data, { policy: 'plan-drops-ticket-in-flight', because: 'cut', command: 'gate resolve' });
    },
    { config: { policies: { 'plan-drops-ticket-in-flight': 'deny' } } },
  ));

void test('a replaced worker still out on a dropped ticket is seen, and no longer once it ends', () => {
  const workers: OrcaWorker[] = [];
  return onFeature(
    async (run) => {
      await approvePlan(run, api, ui);
      const replacement = { ...out('02'), data: { ...out('02').data, orca_task_id: 'retry-02' } };
      await run.record(out('02'), replacement, { type: 'report.submitted', data: { orca_task_id: 'retry-02', verdict: 'partial', report_path: 'r.md' } });
      const denied = await approvePlan(run, api);
      assert.equal(denied.code, 1);
      assert.match(denied.err, /still has: 02 \(builder builder-02\)\n {2}fix: keep it/);
      workers.push({ taskId: 'builder-02', dispatchId: 'ctx', state: 'stopped', attention: [] });
      assert.deepEqual(await resolve(run, 'gate1', '--approve', ...flags([api])).then(({ code, err }) => ({ code, err })), { code: 0, err: '' });
    },
    { config: { policies: { 'plan-drops-ticket-in-flight': 'deny' } }, orca: { workers: () => Promise.resolve(workers) } },
  );
});
