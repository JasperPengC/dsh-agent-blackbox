// Synced behavioral regression tests from agent-blackbox core v0.2.1.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../web/theme.js', import.meta.url), 'utf8')
  .replace(/^import .*$/m, 'const icon = () => ""')
  .replace(/^export /gm, '')

function loadTheme({ embedded = true, saved = 'auto', host = 'light', query = '', systemLight = false } = {}) {
  const values = new Map([['bb-theme', saved]])
  const attributes = new Map([['data-ds-theme-source', 'system']])
  const root = { style: { colorScheme: host }, getAttribute: (key        ) => attributes.get(key), classList: { contains: () => false } }
  const body = { getAttribute: () => null, hasAttribute: (name        ) => name === 'data-ds-dark-theme' && root.style.colorScheme === 'dark' }
  const parentDocument = { documentElement: root, body }
  const rendered = { dataset: {}                          , style: {}                           }
  const events                                                     = []
  const observers                    = []
  const timers                    = []
  const mediaListeners                    = []
  const document = { documentElement: rendered, querySelectorAll: () => [], addEventListener: () => {}, dispatchEvent: (event                         ) => events.push(event) }
  const window = { self: {}, top: {}, parent: { document: parentDocument }, addEventListener: () => {}, matchMedia: () => ({ matches: systemLight, addEventListener: (_        , fn            ) => mediaListeners.push(fn) }) }
  if (!embedded) window.top = window.self
  const context = {
    window, document, location: { search: query }, URLSearchParams,
    localStorage: { getItem: (key        ) => values.get(key), setItem: (key        , value        ) => values.set(key, value) },
    getComputedStyle: (element         ) => element === root ? { colorScheme: root.style.colorScheme, backgroundColor: 'rgba(0, 0, 0, 0)' } : { backgroundColor: 'rgba(0, 0, 0, 0)' },
    CustomEvent: class { detail         ; constructor(_type        , options                     ) { this.detail = options.detail } },
    MutationObserver: class { constructor(fn            ) { observers.push(fn) } observe() {} disconnect() {} },
    setInterval: (fn            ) => timers.push(fn),
  }
  const api = runInNewContext(`${source}\n; ({ initTheme, cycleTheme, resolvedTheme, themeMode, hostThemeHint })`, context)
  return {
    api, values, rendered, events,
    changeHost(theme        ) { root.style.colorScheme = theme; for (const fn of observers) fn() },
    clearHostHint() { root.style.colorScheme = ''; attributes.clear() },
  }
}

test('DSH iframe 默认跟随宿主，独立页面保存的深色偏好不会锁定插件', () => {
  const t = loadTheme({ saved: 'dark', host: 'light' })
  t.api.initTheme()
  assert.equal(t.rendered.dataset.theme, 'light')
  assert.equal(t.api.themeMode(), 'auto')
  assert.equal(t.values.get('bb-theme'), 'dark')
})

test('DSH 在 system 模式下用 color-scheme 表达实际明暗，透明背景不误判为深色', () => {
  const t = loadTheme({ host: 'light' })
  assert.equal(t.api.hostThemeHint(), 'light')
})

test('宿主切换后即时更新 iframe 并发送重绘事件，重复主题不重复重绘', () => {
  const t = loadTheme({ host: 'dark' })
  t.api.initTheme()
  t.changeHost('light')
  assert.equal(t.rendered.dataset.theme, 'light')
  assert.equal(t.events.at(-1)?.detail.theme, 'light')
  t.changeHost('dark')
  assert.equal(t.rendered.dataset.theme, 'dark')
  const count = t.events.length
  t.changeHost('dark')
  assert.equal(t.events.length, count)
})

test('独立页面继续使用并保存自己的手动主题', () => {
  const t = loadTheme({ embedded: false, saved: 'light', host: 'dark' })
  t.api.initTheme()
  assert.equal(t.rendered.dataset.theme, 'light')
  t.api.cycleTheme()
  assert.equal(t.values.get('bb-theme'), 'auto')
})

test('iframe 的临时手动主题不改写独立页面偏好，回到自动后恢复宿主同步', () => {
  const t = loadTheme({ saved: 'light', host: 'dark' })
  t.api.initTheme()
  t.api.cycleTheme()
  assert.equal(t.api.themeMode(), 'dark')
  t.changeHost('light')
  assert.equal(t.rendered.dataset.theme, 'dark')
  assert.equal(t.values.get('bb-theme'), 'light')
  t.api.cycleTheme()
  t.api.cycleTheme()
  assert.equal(t.rendered.dataset.theme, 'light')
})

test('URL 临时主题优先且不改写存储，透明且无主题标记的宿主回退系统偏好', () => {
  const explicit = loadTheme({ saved: 'dark', host: 'dark', query: '?theme=light' })
  explicit.api.initTheme()
  assert.equal(explicit.rendered.dataset.theme, 'light')
  assert.equal(explicit.values.get('bb-theme'), 'dark')
  const fallback = loadTheme({ systemLight: true })
  fallback.clearHostHint()
  fallback.api.initTheme()
  assert.equal(fallback.rendered.dataset.theme, 'light')
})
