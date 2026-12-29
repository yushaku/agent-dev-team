// The history the plugin draws, read off the fold: when each gate waited, and every ticket with a place in the Run.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventType, TeamEvent } from '../domain/events.ts';
import { gateWaits, ticketHistory } from '../domain/state.ts';

const events = (...steps: [type: EventType, data: TeamEvent['data']][]): TeamEvent[] =>
  steps.map(([type, data], seq) => ({ type, data, seq, v: 1, feature: 'f', runId: 'r', actor: 'orchestrator', at: '' }));

const opened = (gate: string): [EventType, TeamEvent['data']] => ['gate.opened', { gate }];
const plan = (...nos: number[]): [EventType, TeamEvent['data']] => ['tickets.planned', { tickets: nos.map((no) => ({ no })) }];
const work = (ticket: string): [EventType, TeamEvent['data']] => ['task.dispatched', { ticket, role: 'builder', round: 1, orca_task_id: ticket }];
const waits = (list: TeamEvent[]) => gateWaits(list).map(({ gate, opened: from, ended }) => [gate, from.seq, ended?.seq]);

void test('a new plan or new work ends a gate2 wait, never a gate1 wait', () => {
  for (const voiding of [plan(1), work('01')]) {
    assert.deepEqual(waits(events(opened('gate1'), opened('gate2'), voiding, opened('gate2'), ['gate.resolved', { gate: 'gate2', approved: true }])), [
      ['gate1', 0, undefined],
      ['gate2', 1, 2],
      ['gate2', 3, 4],
    ]);
  }
});

void test('closing the Run ends every wait', () => {
  assert.deepEqual(waits(events(opened('gate1'), ['run.closed', {}])), [['gate1', 0, 1]]);
});

void test('nothing recorded after the close, as older builds allowed, is history', () => {
  const list = events(plan(1), ['run.closed', {}], opened('gate1'), plan(1, 2), work('02'));
  assert.deepEqual(waits(list), []);
  assert.deepEqual(
    ticketHistory(list, []).map(({ no }) => no),
    ['01'],
  );
});

void test('the history is the current plan and the dropped tickets that had work', () => {
  const history = ticketHistory(events(plan(1, 2, 3), work('01'), plan(3, 4)), []);
  assert.deepEqual(
    history.map(({ no }) => no),
    ['01', '03', '04'],
  );
});
