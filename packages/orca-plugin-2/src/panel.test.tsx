import { mock } from 'node:test';
import { assert, mockHost, mount, test } from 'orca/testing';
import * as panel from './panel.tsx';
import type { RunSummary } from './protocol.ts';

const run = (feature: string): RunSummary => ({
  project: '/repo',
  feature,
  runId: feature,
  startMs: 0,
  endMs: 1,
  running: true,
  tickets: 2,
  workerMs: 1,
  fixRounds: 0,
  attempts: 3,
  usage: { tokens: null, costUsd: null, unknown: 3 },
});

test('lists Runs, re-reads every 5 s while visible and when the worker says so', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const runs = [run('a')];
  let asked = 0;
  const host = mockHost({
    requests: {
      'telemetry.runs': () => {
        asked++;
        return { runs: [...runs], projects: [], failed: [{ project: '/broken', error: 'not a database' }] };
      },
    },
  });
  const view = await mount(panel, { host });
  assert.equal(view.rowsOf({ label: 'Runs' }).length, 1);
  assert.match(view.summary().join(String.fromCharCode(10)), /Cannot read \/broken: not a database/);

  runs.push(run('b'));
  mock.timers.tick(5000);
  await view.settled();
  assert.equal(view.rowsOf({ label: 'Runs' }).length, 2);

  await view.setVisible(false);
  const before = asked;
  mock.timers.tick(5000);
  await view.settled();
  assert.equal(asked, before, 'a hidden panel does not poll');

  await view.post('telemetry.changed', {});
  assert.equal(asked, before + 1);
  assert.deepEqual(view.errors, []);
  await view.unmount();
  mock.timers.reset();
});
