import './team-env.ts'; // first: the team root is read when modules load, and one process may run every test file
import { object, parse } from '../json.ts';
import { env as processEnv } from '../config.ts';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test, type TestContext } from 'node:test';
import { createApi } from '../api.ts';
import { Store } from '../store.ts';
const apiCliTools = '/api/cli-tools';

async function scratch(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'dashboard-api-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function request(api: ReturnType<typeof createApi>, path: string) {
  const url = new URL(path, 'http://localhost');
  const req = { method: 'GET', headers: { host: 'localhost' } };
  return api.routes[url.pathname](req, url) as Promise<Response>;
}

void test('a missing team installation is identified when the API starts', async (t) => {
  const home = await scratch(t);
  const oldTeam = processEnv.AGENT_TEAM_HOME;
  t.after(() => {
    if (oldTeam === undefined) {
      delete processEnv.AGENT_TEAM_HOME;
    } else {
      processEnv.AGENT_TEAM_HOME = oldTeam;
    }
  });
  processEnv.AGENT_TEAM_HOME = home;
  assert.throws(() => createApi(home), /AGENT_TEAM_HOME.*skills/);
  await mkdir(join(home, 'skills'));
  const api = createApi(home);
  await api.close();
});

void test('pending requests resolve on timeout and shutdown', async (t) => {
  const home = await scratch(t);
  const api = createApi(home, { timeoutMs: 1 });
  try {
    const timedOut = await request(api, '/api/data');
    assert.equal(timedOut.status, 503);
    assert.deepEqual(await timedOut.json(), { loading: true });
    const pending = request(api, '/api/data');
    const closing = api.close();
    assert.deepEqual(await (await pending).json(), { loading: true });
    await closing;
    assert.equal((await request(api, '/api/data')).status, 503);
  } finally {
    await api.close();
  }
});

void test('a failed startup backs off before a recovered ledger is reopened', async (t) => {
  const dir = await scratch(t),
    home = join(dir, 'ledger');
  await writeFile(home, 'occupied');
  const api = createApi(home);
  try {
    assert.equal((await request(api, '/api/data')).status, 503);
    await rm(home);
    assert.equal((await request(api, '/api/data')).status, 503);
    await delay(1100);
    const response = await request(api, '/api/data');
    assert.equal(response.status, 200);
    assert.deepEqual(object(await response.json()).projection, { errors: 0, lag: 0 });
  } finally {
    await api.close();
  }
});

void test('the data endpoint reports a quarantined source after the cursor catches up', async (t) => {
  const store = new Store(await scratch(t));
  const source = store.source('rtk', 'history.db');
  store.record(source, 1, 'commands/1', Buffer.from('invalid JSON'));
  const api = createApi(store);
  try {
    const result = await request(api, '/api/data');
    assert.equal(result.status, 200);
    assert.deepEqual(object(await result.json()).projection, { errors: 1, lag: 0 });
  } finally {
    await api.close();
    store.db.close();
  }
});

void test('CLI discovery coalesces, serves cached results, and yields to dashboard data', async (t) => {
  const api = createApi(await scratch(t));
  try {
    const first = request(api, apiCliTools);
    const second = request(api, apiCliTools);
    const data = request(api, '/api/data');
    assert.equal(await Promise.race([first.then(() => 'cli'), data.then(() => 'data')]), 'data');
    const inventory = await (await first).text();
    assert.ok(object(parse(inventory)).generated_at);
    assert.equal(await (await second).text(), inventory);
    assert.equal(await (await request(api, apiCliTools)).text(), inventory);
  } finally {
    await api.close();
  }
});
