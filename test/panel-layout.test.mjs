import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizePanelLayout } from '../web/panel-layout.js'

const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8')
const layout = readFileSync(new URL('../web/panel-layout.js', import.meta.url), 'utf8')

test('resize splitters have visible idle grips and practical hit areas', () => {
  const idleGrip = css.match(/\.panel-splitter::after\s*\{([^}]+)\}/)?.[1] ?? ''
  const sideHitArea = css.match(/\.panel-splitter-rail,\s*\.panel-splitter-inspector\s*\{([^}]+)\}/)?.[1] ?? ''
  const bottomHitArea = css.match(/\.panel-splitter-transport\s*\{([^}]+)\}/)?.[1] ?? ''

  assert.match(idleGrip, /opacity:\s*\.42/)
  const visibleGrip = css.match(/\.panel-splitter::before\s*\{([^}]+)\}/)?.[1] ?? ''
  assert.match(visibleGrip, /opacity:\s*\.9/)
  assert.match(sideHitArea, /width:\s*32px/)
  assert.match(bottomHitArea, /height:\s*32px/)
  assert.match(css, /\.panel-splitter-inspector::before\s*\{[^}]*width:\s*12px;\s*height:\s*44px;/)
  assert.match(css, /\.panel-splitter-rail-mobile::before\s*\{[^}]*width:\s*44px;\s*height:\s*12px;/)
  assert.match(layout, /拖动调整\$\{label\}/)
})

test('restored and resized side panels preserve at least 420px for the center stage', () => {
  assert.deepEqual(
    normalizePanelLayout({ rail: 320, inspector: 480, transport: 148 }, { width: 1121, height: 900 }),
    { rail: 320, inspector: 381, railHeight: 216, transport: 148 },
  )
  assert.deepEqual(
    normalizePanelLayout({ rail: 320, inspector: 480, transport: 148 }, { width: 1200, height: 900 }),
    { rail: 320, inspector: 460, railHeight: 216, transport: 148 },
  )
  assert.deepEqual(
    normalizePanelLayout({ rail: 320, inspector: 480, transport: 148 }, { width: 1120, height: 900 }),
    { rail: 320, inspector: 480, railHeight: 216, transport: 148 },
  )
})

test('narrow drawer and stacked metrics rail keep usable resize controls', () => {
  assert.deepEqual(
    normalizePanelLayout({ inspector: 480, railHeight: 256 }, { width: 600, height: 800 }),
    { rail: 160, inspector: 480, railHeight: 256, transport: 148 },
  )
  assert.match(css, /body\.panel-open \.panel-splitter-inspector\s*\{\s*display:\s*block/)
  assert.match(layout, /key: 'railHeight'/)
  assert.match(css, /\.panel-splitter-rail-mobile/)
  assert.match(css, /grid-template-rows:\s*var\(--rail-height\)\s+minmax\(0,\s*1fr\)/)
  assert.match(css, /body\.rail-expanded \.panel-splitter-rail-mobile\s*\{\s*display:\s*none/)
  assert.match(css, /body\.rail-expanded \.panel-splitter-inspector\s*\{\s*display:\s*none/)
  assert.match(readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'), /e\.target\?\.closest\?\.\('\[role="separator"\]'\)/)
  assert.match(layout, /event\.stopPropagation\(\)/)
})
