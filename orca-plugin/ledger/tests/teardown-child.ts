import './team-env.ts';
import { waitForDashboard, teardowns } from './teardown.ts';
import { attempts } from '../iteration.ts';
import { env as processEnv } from '../config.ts';
import { format } from 'node:util';
// Run by ingest.test.ts in its own node process: a host test that acquires the plugin host, then fails an assertion.
// Without teardown the API worker and ingest timers keep this process alive past the failure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { SOURCE_PATHS, rootOf } from '../sources.ts';

void test('host test that fails after acquiring the host', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'teardown-'));
  // An Orca CLI stand-in that answers every call, so the first ingest pass completes and the host reports ok.
  const orcaStub = join(root, 'orca');
  writeFileSync(
    orcaStub,
    `#!/bin/sh
case "$2" in
run-list) result='{"runs":[{"id":"one"}]}' ;;
worker-list) result='{"workers":[{"dispatchId":"dispatch1"}]}' ;;
*) result='{"raw":true}' ;;
esac
echo "{\\"id\\":$$,\\"result\\":$result}"
`,
    { mode: 0o700 },
  );
  const defer = teardowns(t, () => {
    rmSync(root, { recursive: true, force: true });
  });
  Object.assign(processEnv, {
    AGENT_LEDGER_HOME: join(root, 'ledger'),
    AGENT_LEDGER_ORCA: orcaStub,
  });
  // Empty sources for every kind the ledger ingests (derived, so a new kind cannot read the developer's real histories).
  for (const kind of Object.keys(SOURCE_PATHS)) {
    processEnv['AGENT_LEDGER_' + kind.toUpperCase()] = join(root, kind);
  }
  for (const kind of Object.keys(SOURCE_PATHS)) {
    assert.ok(rootOf(kind).startsWith(root), `source ${kind} reads outside the fixture: ${rootOf(kind)}`);
  }
  const { run, shutdown, hostStatus, dashboardData } = await import('../../src/ledger-host.ts');
  const hostLog: string[] = [];
  defer(shutdown); // right after acquiring, before anything can fail
  await run({ log: (m: string) => void hostLog.push(m), host: { call: async () => {} }, events: { on() {} } });
  // Prove the host is really up before failing: a disabled or rolled-back host would make the failure below prove nothing.
  let state = hostStatus();
  for await (const i of attempts()) {
    if (!(i < 600 && !(state.ingest?.lastPass && state.ingest.lastPass.errors.length === 0))) {
      break;
    }
    await sleep(25);
    state = hostStatus();
  }
  assert.equal(state.ingest?.lastPass?.errors.length, 0, 'HOST-NOT-UP: a clean pass ran ' + hostLog.join(' | '));
  assert.equal(state.ingest.lock, 'held', 'HOST-NOT-UP: the ingest lock is held');
  assert.equal(state.apiError, undefined, 'HOST-NOT-UP: the API started');
  const data = await waitForDashboard(() => dashboardData(7));
  assert.equal(data?.days, 7, 'HOST-NOT-UP: the API is ready');
  process.stdout.write(format('HOST-READY') + '\n');
  assert.fail('FORCED-FAILURE');
});
