import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { barView } from '../dashboard-web/js/orca-source.js'
import { TAB_KEY, VIEWS, savedTab, wireTabs } from '../dashboard-web/js/panel-tabs.js'

const root = join(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(join(root, 'orca-plugin.json'), 'utf8'))
const text = (path) => readFileSync(join(root, path), 'utf8')

test('the dashboard uses one HTML panel inside the plugin', () => {
  assert.equal(manifest.contributes.panels.length, 1)
  const [panel] = manifest.contributes.panels
  assert.equal(panel.id, 'tasks')
  assert.equal(panel.ui, 'html')
  assert.equal(panel.entry, 'dashboard-web/index.html')
  assert.ok(existsSync(join(root, panel.entry)))
})

test('the panel exposes Overview, Tasks, Agents tools and CLI tools', () => {
  const page = text('dashboard-web/index.html')
  const boot = text('dashboard-web/js/orca-panel.js')
  assert.deepEqual(
    VIEWS.map(([id]) => id),
    ['tk-tong-quan', 'tk-theo-repo', 'tk-agents-tools', 'tk-cli-tools'],
  )
  for (const [id] of VIEWS) assert.ok(page.includes(`id="${id}"`))
  assert.ok(boot.includes('wireTabs'))
  assert.ok(boot.includes("'/api/cli-tools'"))
  assert.ok(boot.includes("'cli.tools'"))
})

test('Agents tools keeps three charts with one selectable search view', () => {
  const page = text('dashboard-web/index.html')
  const view = page.slice(page.indexOf('id="tk-agents-tools"'), page.indexOf('id="tk-cli-tools"'))
  for (const id of ['c-skills', 'c-search-agent', 'c-rtk-cmd']) assert.ok(view.includes(`id="${id}"`))
  assert.equal((view.match(/class="chart"/g) || []).length, 3)
})

const button = (tab) => {
  const attrs = {}
  const listeners = {}
  return { dataset: { tab }, attrs, setAttribute: (k, v) => (attrs[k] = v), addEventListener: (e, f) => (listeners[e] = f), click: () => listeners.click() }
}
const store = (init = {}) => ({
  data: { ...init },
  getItem(k) {
    return this.data[k] ?? null
  },
  setItem(k, v) {
    this.data[k] = v
  },
})

test('choosing CLI tools shows that view, marks its button and is restored as the last tab', () => {
  const storage = store()
  const buttons = VIEWS.map(([id]) => button(id))
  const shown = []
  const tab = wireTabs(buttons, storage, (id) => shown.push(id))
  assert.equal(tab.current, 'tk-tong-quan')
  buttons.find((b) => b.dataset.tab === 'tk-cli-tools').click()
  assert.deepEqual(shown, ['tk-cli-tools'])
  assert.equal(tab.current, 'tk-cli-tools')
  assert.equal(storage.data[TAB_KEY], 'tk-cli-tools')
  assert.deepEqual(
    buttons.map((b) => b.attrs['aria-pressed']),
    ['false', 'false', 'false', 'true'],
  )
  // a new boot with the stored value opens CLI tools; junk or a throwing store opens the first tab
  assert.equal(
    wireTabs(
      VIEWS.map(([id]) => button(id)),
      storage,
      () => {},
    ).current,
    'tk-cli-tools',
  )
  assert.equal(savedTab(store({ [TAB_KEY]: 'tk-gone' })), 'tk-tong-quan')
  assert.equal(
    savedTab({
      getItem: () => {
        throw new Error('blocked')
      },
    }),
    'tk-tong-quan',
  )
})

test('a failed snapshot on Overview does not hide CLI tools after switching to it', () => {
  const css = text('dashboard-web/css/orca-panel.css')
  const rule = /#plugin-bar\.empty ~ \.dash-view([^{]*)\{/.exec(css)
  assert.ok(rule, 'the empty-banner rule exists')
  const exempt = [...rule[1].matchAll(/:not\(#([\w-]+)\)/g)].map((m) => m[1])
  const classes = new Set()
  const bar = {
    classList: {
      add: (c) => classes.add(c),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
    },
  }
  const hidden = (id) => classes.has('empty') && !exempt.includes(id)
  const buttons = VIEWS.map(([id]) => button(id))
  const tab = wireTabs(buttons, store(), () => {})
  barView(bar, {}).fail('offline', false) // Overview drew nothing and tasks.open failed
  assert.equal(hidden(tab.current), true)
  buttons.find((b) => b.dataset.tab === 'tk-cli-tools').click()
  assert.equal(tab.current, 'tk-cli-tools')
  assert.equal(classes.has('empty'), true, 'the banner keeps its state')
  assert.equal(hidden('tk-cli-tools'), false, 'the CLI section is not hidden by it')
})

test('the panel page has no top bar, nav, web-UI button, methodology view or link to 4747', () => {
  const page = text('dashboard-web/index.html')
  for (const gone of ['class="topbar"', 'id="tk-nav"', 'class="brand"', 'doc-link', 'tk-cach-tinh', 'src-list']) assert.ok(!page.includes(gone), gone)
  for (const file of ['dashboard-web/js/orca-panel.js', 'dashboard-web/js/sheet.js', 'dashboard-web/js/main.js', 'dashboard-web/css/orca-panel.css'])
    assert.ok(!/4747|plugin-open|openExternal|Giao diện web/.test(text(file)), file)
  assert.ok(!existsSync(join(root, 'dashboard-web/js/tabs/methodology.js')))
  assert.ok(text('dashboard-web/css/orca-panel.css').includes('html.light'), 'the light theme stays')
})
