import { required, object, text } from './json.ts';
import { format } from 'node:util';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import { Store } from './store.ts';
import { projections, projectionStatus } from './derived.ts';
import { build } from './dashboard.ts';
import { skillDoc } from './metadata.ts';
import { skillRoots } from './registry.ts';

const home = text(object(workerData).home);
if (!home) {
  throw new Error('Dashboard worker needs a ledger home');
}
const store = new Store(home);
const refresh = projections(store);
let revision = -1;
function tick() {
  let delay = 1000;
  try {
    const step = refresh.step();
    revision = step.revision;
    if (step.pending) {
      delay = 0;
    }
  } catch (error) {
    process.stderr.write(format('Dashboard projection refresh failed', error) + '\n');
  }
  setTimeout(tick, delay).unref();
}
tick();

let cliResult: string | undefined;
let cliExpires = 0;
let cliPending: Promise<string> | undefined;
function cliTools() {
  if (cliResult && Date.now() < cliExpires) {
    return cliResult;
  }
  return (cliPending ??= new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL('./cli-worker.ts', import.meta.url));
    worker.once('error', reject);
    worker.once('message', (body: string) => {
      cliResult = body;
      cliExpires = Date.now() + 60000;
      resolve(body);
    });
    worker.once('exit', (code) => {
      reject(new Error('CLI discovery exited with code ' + String(code)));
    });
  }).finally(() => {
    cliPending = undefined;
  }));
}

const snapshots = new Map<string, { revision: number; at: number; body: string; errors: number; lag: number }>();
const json = 'application/json',
  plain = 'text/plain';
async function answer(url: string) {
  const { pathname, searchParams: q } = new URL(url, 'http://localhost');
  if (pathname === '/api/team/skill') {
    const doc = skillDoc(q.get('name') || '', skillRoots());
    return doc ? [200, json, JSON.stringify(doc)] : [400, plain + '; charset=utf-8', 'bad name'];
  }
  if (pathname === '/api/cli-tools') {
    return [200, json, await cliTools()];
  }
  const input = q.get('days')?.trim() || '7',
    days = /^[+-]?\d+$/.test(input) ? Math.max(1, Math.min(90, Number(input))) : 7;
  const end = q.get('end');
  let until: number | undefined;
  if (end !== null) {
    const day = new Date(end + 'T00:00:00');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || Number.isNaN(day.getTime()) || day.getDate() !== Number(end.slice(8))) {
      return [400, plain, 'invalid end date'];
    }
    day.setDate(day.getDate() + 1);
    until = day.getTime() / 1000 - 0.001;
  }
  const key = `${String(days)}:${end ?? ''}`;
  const now = Date.now();
  const projection = projectionStatus(store);
  let snap = snapshots.get(key);
  if (!snap || snap.revision !== revision || snap.errors !== projection.errors || snap.lag !== projection.lag || now - snap.at >= 30000) {
    const data = build(store, days, now / 1000, until);
    snap = {
      revision,
      at: Date.now(),
      ...projection,
      body: JSON.stringify({ ...data, projection }),
    };
    snapshots.set(key, snap);
    if (snapshots.size > 4) {
      snapshots.delete(required(snapshots.keys().next().value));
    }
  }
  return [200, json, snap.body];
}
type Request = { id: number; url: string };
async function respond({ id, url }: Request) {
  try {
    required(parentPort).postMessage({ id, response: await answer(url) });
  } catch (error) {
    process.stderr.write(format('Dashboard request failed', error) + '\n');
    required(parentPort).postMessage({ id, response: [503, plain, 'Dashboard data is temporarily unavailable'] });
  }
}
required(parentPort).on('message', (request: Request) => {
  void respond(request);
});
