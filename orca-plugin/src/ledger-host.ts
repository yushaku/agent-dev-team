import { sequence } from '../ledger/iteration.ts'
import { required, object, parse } from '../ledger/json.ts'
// Hosts the ledger in the plugin worker: ingest (one pass now, one every 60 s, one soon after agent or
// workspace events) and the in-process dashboard API the panel's requests read. It opens no port (ADR 0002).
//
// The modules come from the plugin's own folders (../ledger), never from outside it. They are Node-typed and Orca's plugin types carry no Node typings, so they are
// loaded by a computed specifier (tsc does not follow it) and typed by ledger/types.ts, which needs none.
import type { ApiModule, IngestApi, Pass, Status } from '../ledger/types.ts'

export type { Pass, Status }
type Env = { process?: { env: Record<string, string | undefined> } }
const env = (name: string) => (globalThis as Env).process?.env[name]

/** What a test or a status line can see of the host: the ingest status and why the API did not start, if it did not. */
export function hostStatus(): { ingest?: Status; apiError?: string; apiReady: boolean } {
  return { ingest: ingest?.status(), apiError, apiReady: !!apiRoutes }
}

type Api = {
  log(message: string): void
  host: { call(name: string, params: unknown): Promise<unknown> }
  events: { on(event: string, handler: () => void): unknown }
}
type Closing = { close(): Promise<void> }
type Handler = (req: { method?: string; headers?: Record<string, string | undefined> }, url: URL) => unknown

const here = (path: string) => new URL(path, import.meta.url)
const importFile = (file: string): Promise<unknown> => import(/* @vite-ignore */ here('../ledger/' + file).href)
let loader: (file: string) => Promise<unknown> = importFile
/** Test hook: replaces the module loader, to make an import fail. */
export const setModuleLoader = (fn?: (file: string) => Promise<unknown>) => {
  loader = fn ?? importFile
}
const load = <T>(file: string): Promise<T> => loader(file) as Promise<T>

let apiHandle: Closing | undefined
let apiRoutes: Record<string, Handler> | undefined
let ingest: IngestApi | undefined
let apiError: string | undefined
/** Test hook: replaces the in-process API as the source of the Tasks snapshot. */
let override: ((days: number) => Promise<Record<string, unknown>>) | undefined
/** Test hook: replaces the API's routes, to drive the route-to-panel error conversion. */
export const setApiRoutes = (routes?: Record<string, Handler>) => {
  apiRoutes = routes
}
export const setDataSource = (fn?: (days: number) => Promise<Record<string, unknown>>) => {
  override = fn
}

/** Why a dashboard request did not give a snapshot: the structured `loading` flag says "still loading", anything else is a failure. */
export function describeFailure(status: number, body: string): string {
  let loading = false
  try {
    loading = status === 503 && object(parse(body)).loading === true
  } catch {
    /* plain text: a failure, not loading */
  }
  if (loading) {
    return 'HTTP 503, đang tải'
  }
  const text = body.trim().replace(/\s+/g, ' ').slice(0, 120)
  return `HTTP ${String(status)}${text ? `: ${text}` : ''}`
}

/** One GET of the in-process API (no network hop): the status and the body text. */
async function callApi(pathWithQuery: string): Promise<{ status: number; body: string }> {
  const route = apiRoutes?.[pathWithQuery.split('?')[0]]
  if (!route) {
    return { status: 0, body: apiError ?? 'chưa khởi động' }
  }
  const res = (await route({ method: 'GET', headers: { host: '127.0.0.1' } }, new URL('http://127.0.0.1' + pathWithQuery))) as Response
  return { status: res.status, body: await res.text() }
}

/** The dashboard snapshot for the panels, read from the in-process API. */
export async function dashboardData(days: number, end?: string): Promise<Record<string, unknown>> {
  if (override) {
    return override(days)
  }
  const { status, body } = await callApi(`/api/data?days=${String(days)}${end ? '&end=' + encodeURIComponent(end) : ''}`)
  if (status !== 200) {
    throw Object.assign(new Error(`Dashboard API chưa sẵn sàng (${status ? describeFailure(status, body) : body}).`), { code: 'offline' })
  }
  return JSON.parse(body) as Record<string, unknown>
}

/** A skill's document for the panel's skill sheet (`/api/team/skill?name=`); a refusal keeps its HTTP status in the error code. */
export async function skillDoc(name: string): Promise<Record<string, unknown>> {
  const { status, body } = await callApi('/api/team/skill?name=' + encodeURIComponent(name))
  if (status !== 200) {
    throw Object.assign(new Error(status ? body : `Dashboard API chưa sẵn sàng (${body}).`), { code: status ? 'http_' + String(status) : 'offline' })
  }
  return JSON.parse(body) as Record<string, unknown>
}

/** The discovered CLI tools for the panel's CLI tools tab (`/api/cli-tools`). */
export async function cliTools(): Promise<Record<string, unknown>> {
  const { status, body } = await callApi('/api/cli-tools')
  if (status !== 200) {
    throw Object.assign(new Error(status ? describeFailure(status, body) : `Dashboard API chưa sẵn sàng (${body}).`), {
      code: status ? 'http_' + String(status) : 'offline',
    })
  }
  return JSON.parse(body) as Record<string, unknown>
}

/** Activation and shutdown run one after another on this chain, so neither can start while the other drains. */
let chain: Promise<void> = Promise.resolve()
let generation = 0
function enqueue(step: () => Promise<void>): Promise<void> {
  const done = chain.then(step)
  chain = done.catch(() => {}) // a failed step does not block the next one; the caller still sees it
  return done
}

/** Tests mount the worker for the panel handler only; they must not start a real ingest or bind ports. */
const disabled = () => env('TEAM_DASHBOARD_NO_LEDGER') === '1'

/**
 * Stops what a running host holds, in order: the API's worker, then ingest (drain, release).
 * Every step is attempted even if an earlier one fails; the first failure is rethrown afterwards. Safe to call twice.
 */
async function teardown() {
  const a = apiHandle,
    i = ingest
  apiHandle = undefined
  apiRoutes = undefined
  ingest = undefined
  apiError = undefined
  const failures: unknown[] = []
  for await (const stop of sequence([() => a?.close(), () => i?.stop()])) {
    try {
      await stop()
    } catch (e) {
      failures.push(e)
    }
  }
  if (failures.length) {
    throw failures[0]
  }
}

/**
 * Starts the host. Activations are serialized: a new one first waits for earlier steps (a shutdown included) and
 * tears down whatever they left running. Deactivating, or activating again, while modules still load cancels the
 * older activation; its event handlers go inert.
 */
export function run(orca: Api): Promise<void> {
  const mine = ++generation
  const cancelled = () => mine !== generation
  return enqueue(async () => {
    if (disabled()) {
      return
    }
    try {
      // Modules first, before any resource is opened: the optional API import can fail or be slow, and a
      // deactivation that arrives meanwhile must find nothing started.
      const optional = load<ApiModule>('api.ts').then(
        (m) => ({ m }),
        (e: unknown) => ({ e }),
      )
      const [ing, api] = await Promise.all([load<IngestApi>('ingest.ts'), optional])
      if (cancelled()) {
        return
      }
      await teardown() // the previous activation's host, if it got as far as starting one
      if (cancelled()) {
        return
      }
      ingest = ing
      const state = ing.start({
        host: 'orca-plugin',
        onPass: (p: Pass) => {
          orca.log(`ledger pass (${p.reason}) ${String(p.ms)} ms, ${String(p.errors.length)} errors${p.errors[0] ? `: ${p.errors[0]}` : ''}`)
        },
      })
      // The dashboard API is a separate concern: if its module cannot load or it cannot start, ingest still runs.
      try {
        if ('e' in api) {
          throw api.e
        }
        const e = required((globalThis as Env).process).env
        e.AGENT_TEAM_HOME ||= `${env('HOME') ?? ''}/.agents/teams`
        const created = api.m.createApi(state.home)
        apiHandle = created
        apiRoutes = created.routes
      } catch (e) {
        apiError = String(e).split('\n')[0]
        orca.log(`dashboard API not started: ${apiError}`)
      }
      for (const event of ['agent.status.changed', 'workspace.created', 'workspace.removed']) {
        orca.events.on(event, () => {
          if (!cancelled()) {
            ing.trigger(event)
          }
        })
      }
    } catch (e) {
      orca.log(`ledger host failed to start: ${String(e)}`)
      try {
        await teardown()
      } catch (again) {
        orca.log(`cleanup after the failed start also failed: ${String(again)}`)
      } // nothing stays half started
    }
  })
}

/** Deactivates: cancels an activation still loading, then (after any step ahead of it) stops the API and ingest. Overlapping calls finish in order. */
export function shutdown(): Promise<void> {
  generation++
  return enqueue(teardown)
}
