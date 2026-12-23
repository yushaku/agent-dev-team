// The panel's data source: answers dash.js's fetch("/api/data?days=N") from a cached snapshot or the worker,
// and tells the status bar what happened. No DOM or Orca globals here, so scripts/source.test.mjs can run it.

/** @param {{ real: typeof fetch, base: string, ask(days: number, end?: string): Promise<object>, cached(days: number | string): object | null,
 *  remember(days: number | string, data: object): void, firstDays: number | string, extra?: Record<string, (url: URL) => Promise<object>>, hasCharts(): boolean,
 *  ok(): void, fail(error: Error & { code?: string }, hadCharts: boolean): void }} d */
export function makeFetch(d) {
  let fromCache = d.cached(d.firstDays) ? d.firstDays : 0
  return async (input, init) => {
    const url = new URL(String(input), d.base)
    const extra = d.extra?.[url.pathname]
    if (extra) {
      try {
        const data = await extra(url)
        return { ok: true, status: 200, json: async () => data }
      } catch (e) {
        return {
          ok: false,
          status: Number(/^http_(\d+)$/.exec(e.code ?? '')?.[1]) || (e.code === 'too_large' ? 413 : 503),
          json: async () => ({ error: String(e.message || '') }),
        }
      }
    }
    if (url.pathname !== '/api/data') {
      return d.real(input, init)
    }
    const days = Number(url.searchParams.get('days')) || 7
    const end = url.searchParams.get('end') || ''
    const key = end ? `${days}:${end}` : days
    if (fromCache === key) {
      fromCache = 0
      const data = d.cached(key)
      if (data) {
        return { ok: true, status: 200, json: async () => data }
      }
    }
    try {
      const data = await d.ask(days, end)
      d.ok()
      d.remember(key, data)
      return { ok: true, status: 200, json: async () => data }
    } catch (e) {
      d.fail(e, d.hasCharts())
      return { ok: false, status: 503, json: async () => ({}) }
    }
  }
}

/** Status bar state: an error over drawn charts keeps them; an error with nothing drawn hides the empty frames until a retry works. */
export function barView(bar, msg) {
  return {
    ok() {
      bar.classList.remove('error', 'empty')
      bar.hidden = true
      msg.textContent = ''
    },
    fail(text, hadCharts) {
      bar.classList.add('error')
      bar.classList.toggle('empty', !hadCharts)
      bar.hidden = false
      msg.textContent = text
    },
  }
}

/**
 * Reads one snapshot as chunks. `request(name, input)` calls the worker. The ids are unique per worker
 * lifetime, so a restart answers `expired` instead of another snapshot's data; the requested range is then
 * opened again, once. Every piece is checked against the open it came from.
 */
export function makeAsk(request) {
  async function chunks(open, index = 0, pieces = []) {
    if (index >= open.chunks) {
      return JSON.parse(pieces.join(''))
    }
    const reply = await request('tasks.chunk', { id: open.id, index })
    if (reply.id !== undefined && reply.id !== open.id) {
      throw Object.assign(new Error('chunk from another snapshot'), { code: 'expired' })
    }
    pieces.push(reply.chunk)
    return chunks(open, index + 1, pieces)
  }
  async function ask(days, end = '', attempt = 0) {
    const open = await request('tasks.open', { days, ...(end ? { end } : {}) })
    if (open.days !== undefined && open.days !== days) {
      throw new Error(`worker opened ${open.days} days, not ${days}`)
    }
    if (end && open.end !== end) {
      throw new Error('worker opened another date range')
    }
    try {
      return await chunks(open)
    } catch (e) {
      if (e.code === 'expired' && attempt < 2) {
        return ask(days, end, attempt + 1)
      }
      throw e
    }
  }
  return (days, end) => ask(days, end)
}

/** Whether the view this panel shows has drawn a chart: the offline bar hides the empty frames only when it has not. */
export function viewHasCharts(doc, viewId) {
  return !!doc.querySelector('#' + viewId + ' .chart-scroll svg')
}
