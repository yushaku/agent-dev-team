// The cycle of docs/lifecycle.md, from event lists alone: which stage a Run is in and what `next:` says.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventType, TeamEvent } from '../domain/events.ts';
import { itemLines, nextSteps } from '../domain/next.ts';
import { fold } from '../domain/state.ts';

type Step = readonly [EventType, Readonly<Record<string, unknown>>];

const endTurn = 'nothing to do; end the turn';
const openGate1 = 'team gate open gate1 --feature f --material <spec>';
const changes = 'changes requested';
/** A role that does not check. */
const outsider = 'support-engineer';
const askGate1 =
  'wait for the PO, then: team gate resolve gate1 --feature f --approve --answer "<answer>" --ticket <path/NN-slug.md>[:<blocked-by>,...] (one per ticket), or --reject --answer "<answer>"';
const askGate2 = 'wait for the PO, then: team gate resolve gate2 --feature f --approve --answer "<answer>", or --reject --answer "<answer>"';
const openGate2 = 'team gate open gate2 --feature f --material <delivery notes>';
const build = (ticket: string) => `team dispatch builder --ticket ${ticket} --feature f`;
const review = (ticket: string) => `team dispatch reviewer --ticket ${ticket} --feature f`;

const started: Step = ['run.started', { objective: 'o', branch: 'feat/f', worktree: '/w', base: 'main' }];
const opened = (gate: string): Step => ['gate.opened', { gate, material: 'm.md' }];
const resolved = (gate: string, approved = true): Step => ['gate.resolved', { gate, answer: 'ok', approved }];
const planned = (...tickets: { no: number | string; blocked_by?: (number | string)[] }[]): Step => ['tickets.planned', { tickets }];
const sent = (role: string, ticket: string, round = 1, attempt = 1): Step => [
  'task.dispatched',
  { ticket, role, round, attempt, orca_task_id: `${ticket}-${role}-${String(round)}-${String(attempt)}`, dispatch_id: 'd', catalog: 'c' },
];
const report = (verdict: string, role: string, ticket: string, round = 1, attempt = 1): Step => [
  'report.submitted',
  { orca_task_id: `${ticket}-${role}-${String(round)}-${String(attempt)}`, verdict, report_path: 'r.md' },
];
const built = (ticket: string, round = 1): Step[] => [sent('builder', ticket, round), report('implemented', 'builder', ticket, round)];
const reviewed = (verdict: string, ticket: string, round = 1): Step[] => [sent('reviewer', ticket, round), report(verdict, 'reviewer', ticket, round)];
const passed = (ticket: string): Step[] => [...built(ticket), ...reviewed('pass', ticket)];

const checked = (role: string, verdict: string, ticket: string, round = 1): Step[] => [sent(role, ticket, round), report(verdict, role, ticket, round)];

const decideFor = (ticket: string, role: string, verdict: string) =>
  `decide on ticket ${ticket} (${role}: ${verdict}): send back (team dispatch ${role} --ticket ${ticket} --feature f), re-scope (${openGate1}) or ask the PO`;

const decideBusy = (ticket: string, role: string, verdict: string) =>
  `decide on ticket ${ticket} (${role}: ${verdict}): re-scope (${openGate1}) or ask the PO; no agent slot is left, send back later`;

const run = (...steps: Step[]) =>
  fold(
    'f',
    steps.map(([type, data], index): TeamEvent => ({ type, data, v: 1, feature: 'f', runId: 'run_1', actor: 'orchestrator', seq: index + 1, at: '' })),
    ['reviewer', 'qc'],
  );

/** Ticket 02 waits for 01. */
const approved = [started, opened('gate1'), resolved('gate1'), planned({ no: 1 }, { no: 2, blocked_by: [1] })];
const oneTicket = [started, opened('gate1'), resolved('gate1'), planned({ no: 1 })];

function expectStep(steps: Step[], stage: string, next: string, maxAgents = 3) {
  const state = run(...steps);
  assert.deepEqual({ stage: state.stage, next: itemLines(nextSteps(state, { maxAgents })) }, { stage, next: `${next}\n` });
}

void test('planning until gate1 opens, then the PO answers', () => {
  expectStep([], 'planning', 'team init f --objective "<text>"');
  expectStep([started], 'planning', openGate1);
  expectStep([started, opened('gate1')], 'gate1', askGate1);
});

void test('a rejected gate1 goes back to planning, also when an earlier plan was approved', () => {
  const revise = `revise the spec for the PO's answer (team log --feature f), then: ${openGate1}`;
  expectStep([started, opened('gate1'), resolved('gate1', false)], 'planning', revise);
  expectStep([...approved, opened('gate1'), resolved('gate1', false)], 'planning', revise);
  expectStep([started, opened('gate1'), resolved('gate1', false), opened('gate1')], 'gate1', askGate1);
});

void test('a rejected gate2 is for the Orchestrator to decide, until a fix or a new plan', () => {
  const rejected = [...oneTicket, ...passed('01'), opened('gate2'), resolved('gate2', false)];
  expectStep(rejected, 'judgement', `decide on the PO's answer to gate2 (team log --feature f): dispatch fixes (${build('<no>')}) or re-scope (${openGate1})`);
  expectStep([...rejected, sent('builder', '01', 1, 2)], 'building', endTurn);
  expectStep([...rejected, sent('builder', '01', 1, 2), report('implemented', 'builder', '01', 1, 2)], 'reviewing', review('01'));
  const rescoped = [...rejected, opened('gate1'), resolved('gate1')];
  expectStep([...rescoped, planned({ no: 1 }, { no: 2 })], 'building', build('02'));
  expectStep([...rescoped, planned({ no: 1 })], 'gate2', openGate2);
});

void test('a ticket goes builder, reviewer, pass, then the next ticket', () => {
  expectStep(approved, 'building', build('01'));
  expectStep([...approved, sent('builder', '01')], 'building', endTurn);
  expectStep([...approved, ...built('01')], 'reviewing', review('01'));
  expectStep([...approved, ...built('01'), sent('reviewer', '01')], 'reviewing', endTurn);
  expectStep([...approved, ...passed('01')], 'building', build('02'));
});

void test('changes requested starts a fix round that ends in a new review', () => {
  const sentBack = [...approved, ...built('01'), ...reviewed(changes, '01')];
  expectStep(sentBack, 'fixing', build('01'));
  assert.equal(run(...approved).tickets[0]?.round, 1);
  assert.equal(run(...sentBack).tickets[0]?.round, 2);
  expectStep([...sentBack, sent('builder', '01', 2)], 'building', endTurn);
  expectStep([...sentBack, ...built('01', 2)], 'reviewing', review('01'));
  expectStep([...sentBack, ...built('01', 2), ...reviewed(changes, '01', 2)], 'fixing', build('01'));
  expectStep([...sentBack, ...built('01', 2), ...reviewed('pass', '01', 2)], 'building', build('02'));
});

void test('ready tickets are listed lowest number first, whatever order the plan lists', () => {
  const plan = planned({ no: 10 }, { no: 2 }, { no: '01', blocked_by: ['02'] });
  const start = [started, opened('gate1'), resolved('gate1'), plan];
  expectStep(start, 'building', `${build('02')}\n${build('10')}`);
  expectStep([...start, ...passed('02')], 'building', `${build('01')}\n${build('10')}`);
  expectStep([...start, ...passed('02'), ...passed('01')], 'building', build('10'));
});

void test('any other verdict is for the Orchestrator to decide', () => {
  for (const verdict of ['partial', 'blocked', 'failed', 'inconclusive']) {
    expectStep([...approved, sent('builder', '01'), report(verdict, 'builder', '01')], 'judgement', decideOn('builder', verdict));
    expectStep([...approved, ...built('01'), ...reviewed(verdict, '01')], 'judgement', decideOn('reviewer', verdict));
  }
  // A builder cannot pass its own ticket.
  expectStep([...approved, sent('builder', '01'), report('pass', 'builder', '01')], 'judgement', decideOn('builder', 'pass'));
  expectStep([...approved, sent('builder', '01'), report('blocked', 'builder', '01'), sent('builder', '01', 1, 2)], 'building', endTurn);
});

void test('tickets that block each other are for the Orchestrator to decide', () => {
  const plan = planned({ no: 1, blocked_by: [2] }, { no: 2, blocked_by: [1] });
  expectStep(
    [started, opened('gate1'), resolved('gate1'), plan],
    'judgement',
    'decide: every ticket left is blocked by one that cannot pass; re-scope (team gate open gate1 --feature f --material <spec>) or ask the PO',
  );
});

void test('a retry replaces the Task: only its report counts', () => {
  const retried = [...approved, sent('builder', '01'), sent('builder', '01', 1, 2)];
  expectStep([...retried, report('failed', 'builder', '01')], 'building', endTurn);
  // The replaced worker may still write in the ticket's worktree: nothing else goes there until it reports or ends.
  const rebuilt = [...retried, report('implemented', 'builder', '01', 1, 2)];
  expectStep(rebuilt, 'reviewing', endTurn);
  expectStep([...rebuilt, report('failed', 'builder', '01')], 'reviewing', review('01'));
});

void test('a gate opened while a Task is out still waits for the PO', () => {
  const reopened = [...approved, sent('builder', '01'), opened('gate1')];
  expectStep(reopened, 'building', askGate1);
  expectStep([...reopened, report('implemented', 'builder', '01')], 'gate1', askGate1);
  expectStep([...approved, ...built('01'), sent('reviewer', '01'), opened('gate1')], 'reviewing', askGate1);
});

void test('with parallel tickets: fill the free slots while Tasks are out; decide, fix, review, build', () => {
  const start = [started, opened('gate1'), resolved('gate1'), planned({ no: 1 }, { no: 2 }, { no: 3 }, { no: 4 })];
  const reviewing = [...start, ...built('03')];
  const fixing = [...reviewing, ...built('02'), ...reviewed(changes, '02')];
  expectStep([...reviewing, sent('builder', '02')], 'building', [review('03'), build('01')].join('\n'), 3);
  expectStep([...reviewing, sent('builder', '02')], 'building', endTurn, 1);
  expectStep(reviewing, 'reviewing', [review('03'), build('01'), build('02'), build('04')].join('\n'), 4);
  expectStep(fixing, 'fixing', [build('02'), review('03'), build('01'), build('04')].join('\n'), 4);
  assert.equal(run(...fixing, sent('builder', '04'), report('blocked', 'builder', '04')).stage, 'judgement');
});

void test('every ticket passed: gate2, close, closed', () => {
  const done = [...approved, ...passed('01'), ...passed('02')];
  const answered = [...done, opened('gate2'), resolved('gate2')];
  expectStep(done, 'gate2', openGate2);
  expectStep([...done, opened('gate2')], 'gate2', askGate2);
  expectStep(answered, 'closing', 'team close --feature f');
  expectStep([...answered, ['run.closed', { merged: false }]], 'closed', endTurn);
});

void test('work sent out after gate2 needs a new gate2', () => {
  const answered = [...oneTicket, ...passed('01'), opened('gate2'), resolved('gate2')];
  expectStep([...answered, sent('builder', '01', 2)], 'building', endTurn);
  expectStep([...answered, ...built('01', 2), ...reviewed('pass', '01', 2)], 'gate2', openGate2);
});

void test('a new plan keeps the progress of the tickets it still lists', () => {
  const replanned = [...approved, ...passed('01'), opened('gate1'), resolved('gate1'), planned({ no: 1 }, { no: 3 })];
  expectStep(replanned, 'building', build('03'));
});

const decideOn = (role: string, verdict: string) => decideFor('01', role, verdict);

void test('a ticket passes when every check since the latest build passed', () => {
  const after = [...oneTicket, ...built('01')];
  const pass = [...after, ...checked('reviewer', 'pass', '01')];
  expectStep(pass, 'gate2', openGate2);
  expectStep([...pass, sent('qc', '01')], 'reviewing', endTurn);
  expectStep([...pass, ...checked('qc', 'pass', '01')], 'gate2', openGate2);
  expectStep([...after, ...checked('qc', 'pass', '01')], 'gate2', openGate2);
  // A role that does not check says nothing about the build.
  expectStep([...pass, ...checked(outsider, 'implemented', '01')], 'gate2', openGate2);
});

void test('any check asking for changes starts one fix round', () => {
  const asked = [...oneTicket, ...built('01'), ...checked('reviewer', 'pass', '01'), ...checked('qc', changes, '01')];
  expectStep(asked, 'fixing', build('01'));
  assert.equal(run(...asked).tickets[0]?.round, 2);
  const both = [...oneTicket, ...built('01'), ...checked('reviewer', changes, '01'), ...checked('qc', changes, '01', 2)];
  assert.equal(run(...both).tickets[0]?.round, 2);
  expectStep([...both, ...checked(outsider, 'blocked', '01', 2)], 'fixing', build('01'));
});

void test('a check after the fix round counts only the checks after the new build', () => {
  const asked = [...oneTicket, ...built('01'), ...checked('reviewer', changes, '01'), ...checked('qc', 'inconclusive', '01', 2)];
  const rebuilt = [...asked, ...built('01', 2)];
  expectStep(rebuilt, 'reviewing', review('01'));
  expectStep([...rebuilt, ...checked('reviewer', 'pass', '01', 2)], 'gate2', openGate2);
});

void test('a judgement verdict of any check is for the Orchestrator, whichever reported last', () => {
  const after = [...oneTicket, ...built('01')];
  const unsure = checked('qc', 'inconclusive', '01');
  const pass = checked('reviewer', 'pass', '01');
  expectStep([...after, ...pass, ...unsure], 'judgement', decideOn('qc', 'inconclusive'));
  expectStep([...after, ...unsure, ...pass], 'judgement', decideOn('qc', 'inconclusive'));
  expectStep([...after, ...pass, ...unsure, sent('qc', '01', 1, 2), report('pass', 'qc', '01', 1, 2)], 'gate2', openGate2);
});

const done = 'implemented';

void test('a report of a role that does not check does not hide the latest build', () => {
  const looked = checked(outsider, done, '01');
  const after = [...oneTicket, ...built('01')];
  expectStep([...after, ...looked], 'reviewing', review('01'));
  const partial = [...oneTicket, sent('builder', '01'), report('partial', 'builder', '01')];
  expectStep([...partial, ...looked], 'judgement', decideOn('builder', 'partial'));
});

void test('every actionable ticket is listed: judgement, then fix, review, build', () => {
  const plan = planned({ no: 1 }, { no: 2 }, { no: 3 }, { no: 4 }, { no: 5, blocked_by: [1] });
  const steps = [
    started,
    opened('gate1'),
    resolved('gate1'),
    plan,
    ...built('02'),
    ...built('03'),
    ...reviewed(changes, '03'),
    sent('builder', '04'),
    report('blocked', 'builder', '04'),
  ];
  assert.deepEqual(nextSteps(run(...steps), { maxAgents: 4 }), [
    { kind: 'judgement', line: decideFor('04', 'builder', 'blocked'), ticket: '04', role: 'builder', verdict: 'blocked' },
    { kind: 'fix', line: build('03'), ticket: '03', role: 'builder' },
    { kind: 'review', line: review('02'), ticket: '02', role: 'reviewer' },
    { kind: 'build', line: build('01'), ticket: '01', role: 'builder' },
  ]);
  // No free slot: nothing else can start, but the decision can be taken.
  expectStep([...steps, sent('builder', '01')], 'building', decideBusy('04', 'builder', 'blocked'), 1);
  // A ticket with a worker out is offered for nothing; the free slots go to the others in the same order.
  expectStep([...steps, sent('builder', '04', 1, 2)], 'building', `${build('03')}\n${review('02')}`, 3);
  expectStep([...steps, sent('builder', '03', 2)], 'building', `${decideBusy('04', 'builder', 'blocked')}\n${review('02')}\n${build('01')}`);
});

void test('while a Task is out, a rejected gate2 can still be decided', () => {
  const steps = [...approved, ...passed('01'), sent('builder', '02'), opened('gate2'), resolved('gate2', false)];
  expectStep(
    steps,
    'building',
    "decide on the PO's answer to gate2 (team log --feature f): re-scope (team gate open gate1 --feature f --material <spec>); no agent slot is left, dispatch fixes later",
    1,
  );
});

void test('an open gate is listed whatever else is going on', () => {
  expectStep([...approved, sent('builder', '01'), opened('gate2')], 'building', askGate2);
  expectStep([...approved, opened('gate2')], 'building', `${build('01')}\n${askGate2}`);
});
