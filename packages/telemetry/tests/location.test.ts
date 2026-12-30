import assert from 'node:assert/strict';
import { test } from 'node:test';
import { telemetryDbPath } from '../src/index.ts';

test('the database is under AGENT_TELEMETRY_HOME, by default ~/.agents/telemetry', () => {
  assert.equal(telemetryDbPath({ AGENT_TELEMETRY_HOME: '/t' }), '/t/telemetry.db');
  assert.equal(telemetryDbPath({ HOME: '/home/u', AGENT_TELEMETRY_HOME: '' }), '/home/u/.agents/telemetry/telemetry.db');
});
