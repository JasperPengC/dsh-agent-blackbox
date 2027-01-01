import { hydrateIcons } from './icons.js'
import { initTheme } from './theme.js'
import { initTooltips } from './tooltip.js'
import { coverageMessage, filterPatterns, pageState, renderPattern, renderComparison } from './reliability-view.js'
import { compareReliabilitySnapshots, parseReliabilitySnapshot, toReliabilitySnapshot } from './reliability-comparison.js'

const $ = (selector) => document.querySelector(selector)
const runtimeSelect = $('#runtime')
const kindSelect = $('#kind')
const repeatedOnly = $('#repeatedOnly')
const stateBox = $('#state')
const stateTitle = $('#stateTitle')
const stateDetail = $('#stateDetail')
const coverageBox = $('#coverage')
const patternsBox = $('#patterns')

let report = null
let error = null
let loading = true
let requestId = 0

function render() {
  const state = pageState(report, loading, error)
  $('#downloadSnapshot').disabled = !report || loading || !!error
  stateTitle.textContent = state.title
  stateDetail.textContent = state.detail
  stateBox.hidden = state.kind === 'results'
  coverageBox.hidden = !report
  coverageBox.textContent = report ? coverageMessage(report.coverage) : ''
  if (!report) {
    patternsBox.innerHTML = ''
    return
  }
  const patterns = filterPatterns(report.patterns, {
    runtime: runtimeSelect.value,
    kind: kindSelect.value,
    repeatedOnly: repeatedOnly.checked,
  })
  if (patterns.length === 0 && report.patterns.length > 0) {
    patternsBox.innerHTML = '<div class="rel-state"><h2>没有匹配的模式</h2><p>调整 runtime、模式或重复项筛选。</p></div>'
    return
  }
  patternsBox.innerHTML = patterns.map(renderPattern).join('')
}

function queryPath(refresh = false) {
  const params = new URLSearchParams()
  if (runtimeSelect.value !== 'all') params.set('runtime', runtimeSelect.value)
  params.set('limit', '500')
  if (refresh) params.set('refresh', '1')
  return `api/reliability?${params.toString()}`
}

function downloadJson(value, filename) {
  const href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

$('#downloadSnapshot').addEventListener('click', () => {
  if (!report || loading || error) return
  try {
    downloadJson(toReliabilitySnapshot(report), 'observations.blackbox-reliability.json')
    $('#actionStatus').textContent = '已下载匿名观察快照。'
  } catch {
    $('#actionStatus').textContent = '当前快照无法导出，请重新扫描。'
  }
})

patternsBox.addEventListener('click', async (event) => {
  const button = event.target.closest('.rel-capture')
  if (!button || button.disabled) return
  button.disabled = true
  $('#actionStatus').textContent = '正在生成脱敏分类用例…'
  try {
    const params = new URLSearchParams({ file: button.dataset.file, seq: button.dataset.seq })
    const response = await fetch(`api/case?${params}`, { cache: 'no-store' })
    if (!response.ok) throw new Error('capture failed')
    const bundle = await response.json()
    downloadJson(bundle, `${bundle.caseId}.blackbox-case.json`)
    $('#actionStatus').textContent = '已下载脱敏用例。可用 blackbox case verify 离线复验分类。'
  } catch {
    $('#actionStatus').textContent = '用例生成失败；请重新扫描后选择支持的证据。'
  } finally {
    button.disabled = false
  }
})

const snapshots = { before: null, after: null }
const fileRequests = { before: 0, after: 0 }
function renderLoadedComparison() {
  $('#comparison').innerHTML = snapshots.before && snapshots.after
    ? renderComparison(compareReliabilitySnapshots(snapshots.before, snapshots.after, { sameSessionSet: $('#sameSessionSet').checked }))
    : '<p class="rel-coverage">选择之前和当前的快照后显示变化；请确认它们来自同一批会话。</p>'
}
for (const side of ['before', 'after']) {
  $(`#${side}Snapshot`).addEventListener('change', async (event) => {
    const current = ++fileRequests[side]
    const file = event.target.files?.[0]
    $('#sameSessionSet').checked = false
    snapshots[side] = null
    renderLoadedComparison()
    if (!file) {
      return
    }
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('oversize')
      const parsed = parseReliabilitySnapshot(JSON.parse(await file.text()))
      if (current !== fileRequests[side]) return
      snapshots[side] = parsed
      renderLoadedComparison()
    } catch {
      if (current !== fileRequests[side]) return
      $('#comparison').textContent = '无法读取该快照：请选择格式正确、大小不超过 2 MiB 的匿名快照。'
    }
  })
}
$('#sameSessionSet').addEventListener('change', renderLoadedComparison)
$('#clearComparison').addEventListener('click', () => {
  for (const side of ['before', 'after']) {
    fileRequests[side]++
    snapshots[side] = null
    $(`#${side}Snapshot`).value = ''
  }
  $('#sameSessionSet').checked = false
  renderLoadedComparison()
})

async function load(refresh = false) {
  const current = ++requestId
  loading = true
  error = null
  render()
  try {
    const response = await fetch(queryPath(refresh), { cache: 'no-store' })
    const body = await response.json()
    if (current !== requestId) return
    if (!response.ok) throw new Error(body.error || `扫描失败（${response.status}）`)
    if (body.report) report = body.report
    loading = body.loading === true
    error = body.error ?? null
    render()
    if (loading) setTimeout(() => { if (current === requestId) void load(false) }, 300)
  } catch (caught) {
    if (current !== requestId) return
    loading = false
    error = caught instanceof Error ? caught.message : String(caught)
    render()
  }
}

initTheme()
initTooltips()
hydrateIcons()
$('#refresh').addEventListener('click', () => { void load(true) })
runtimeSelect.addEventListener('change', () => { report = null; void load() })
kindSelect.addEventListener('change', render)
repeatedOnly.addEventListener('change', render)
void load()
