import { Worker } from 'node:worker_threads';
import { teamRoot } from './roots.ts';
import { dirname } from 'node:path';
import type { Route } from './types.ts';
import type { Store } from './store.ts';

// The panel's requests, answered in-process by the plugin worker: no HTTP listener serves them.
const apiPaths = new Set(['/api/data', '/api/team/skill', '/api/cli-tools']);
type WorkerReply = [number, string, string | Buffer];
const loading: WorkerReply = [503, 'application/json', JSON.stringify({ loading: true })];
export function createApi(ledger: Store | string, { timeoutMs = 10000 } = {}) {
  teamRoot();
  const home =
    typeof ledger === 'string'
      ? ledger
      : dirname(
          String(
            ledger.db
              .prepare('PRAGMA database_list')
              .all()
              .find((d) => d.name === 'main')!.file,
          ),
        );
  let worker: Worker | undefined,
    closed = false,
    next = 0,
    retryAt = 0;
  const pending = new Map<number, (r: WorkerReply) => void>();
  function startWorker() {
    const w = new Worker(new URL('./api-worker.ts', import.meta.url), { workerData: { home } });
    worker = w;
    w.on('message', ({ id, response }) => {
      pending.get(id)?.(response);
    });
    w.on('error', (e) => console.error('Dashboard worker failed', e));
    w.on('exit', () => {
      if (worker !== w) return;
      worker = undefined;
      retryAt = Date.now() + 1000;
      for (const cb of pending.values()) cb(loading);
    });
  }
  startWorker();
  function dispatch(url: string) {
    if (closed || (!worker && Date.now() < retryAt)) return Promise.resolve(loading);
    if (!worker) startWorker();
    const id = next++;
    return new Promise<WorkerReply>((done) => {
      function finish(reply: WorkerReply) {
        clearTimeout(timer);
        pending.delete(id);
        done(reply);
      }
      const timer = setTimeout(() => finish(loading), timeoutMs);
      pending.set(id, finish);
      worker!.postMessage({ id, url });
    });
  }
  function response([status, type, body]: WorkerReply) {
    return new Response(typeof body === 'string' ? body : new Uint8Array(body), {
      status,
      headers: {
        'Content-Type': type,
        'Content-Length': String(Buffer.byteLength(body)),
        'Cache-Control': 'no-store',
      },
    });
  }
  async function route(req: { method?: string }, url: URL) {
    if (req.method !== 'GET') return response([405, 'text/plain', 'method not allowed']);
    try {
      if (!apiPaths.has(url.pathname)) return response([404, 'text/plain', 'not found']);
      return response(await dispatch(url.pathname + url.search));
    } catch {
      return response([500, 'text/plain', 'Dashboard request failed']);
    }
  }
  const routes: Record<string, Route> = Object.fromEntries([...apiPaths].map((path) => [path, route]));
  return {
    routes,
    async close() {
      closed = true;
      for (const cb of pending.values()) cb(loading);
      await worker?.terminate();
    },
  };
}
