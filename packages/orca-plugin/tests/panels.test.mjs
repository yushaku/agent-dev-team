import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TAB_KEY, VIEWS, savedTab, wireTabs } from '../dashboard-web/js/panel-tabs.js'
const dashboardWebIndexHtml = 'dashboard-web/index.html'
const tkTongQuan = 'tk-tong-quan'
const tkCliTools = 'tk-cli-tools'

const root = join(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(join(root, 'orca-plugin.json'), 'utf8'))

test('the dashboard uses one HTML panel inside the plugin', () => {
  assert.equal(manifest.contributes.panels.length, 1)
  const [panel] = manifest.contributes.panels
  assert.equal(panel.id, 'tasks')
  assert.equal(panel.ui, 'html')
  assert.equal(panel.entry, dashboardWebIndexHtml)
  assert.ok(existsSync(join(root, panel.entry)))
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
  assert.equal(tab.current, tkTongQuan)
  buttons.find((b) => b.dataset.tab === tkCliTools).click()
  assert.deepEqual(shown, [tkCliTools])
  assert.equal(tab.current, tkCliTools)
  assert.equal(storage.data[TAB_KEY], tkCliTools)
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
    tkCliTools,
  )
  assert.equal(savedTab(store({ [TAB_KEY]: 'tk-gone' })), tkTongQuan)
  assert.equal(
    savedTab({
      getItem: () => {
        throw new Error('blocked')
      },
    }),
    tkTongQuan,
  )
})
