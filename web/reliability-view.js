export const RELIABILITY_KIND_LABEL = {
  tool_failure: '工具明确失败',
  tool_unknown: '工具返回但成败未记录',
  retry_incomplete: '重试记录不完整',
  retry_started_no_activity: '重试启动后未观察到活动',
}

export const RUNTIME_LABEL = { dsh: 'DSH', 'claude-code': 'Claude Code', codex: 'Codex' }

const DIMENSION_LABEL = {
  tool: '工具',
  provider: 'Provider',
  failureCode: '结构化错误码',
  failureStatus: '状态码',
  retryIssue: '记录问题',
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}

export function filterPatterns(patterns, filters = {}) {
  const runtime = filters.runtime ?? 'all'
  const kind = filters.kind ?? 'all'
  const repeatedOnly = filters.repeatedOnly === true
  return [...patterns]
    .filter((pattern) => runtime === 'all' || pattern.runtime === runtime)
    .filter((pattern) => kind === 'all' || pattern.kind === kind)
    .filter((pattern) => !repeatedOnly || pattern.repeated)
    .sort((a, b) => Number(b.repeated) - Number(a.repeated) || b.sessionCount - a.sessionCount || b.occurrenceCount - a.occurrenceCount || a.fingerprint.localeCompare(b.fingerprint))
}

export function pageState(report, loading, error) {
  if (loading && report) return { kind: 'refreshing', title: '正在更新本机扫描', detail: '下方暂时显示上一份扫描结果；更新完成前不要把它当作最新覆盖。扫描在独立 worker 中运行，DSH 回放仍可继续使用。' }
  if (loading) return { kind: 'loading', title: '正在扫描本机会话', detail: '扫描在独立 worker 中运行，DSH 回放仍可继续使用。' }
  if (error) return { kind: 'error', title: '扫描未完成', detail: error }
  if (!report || report.coverage.discovered === 0) return { kind: 'no-sessions', title: '没有发现本机会话', detail: '检查 DSH、Claude Code 或 Codex 的本机会话目录。' }
  if (report.coverage.scanned === 0) return { kind: 'unreadable', title: '没有可读取的会话', detail: `${report.coverage.skipped} 个会话无法读取；扫描结果不能解释为没有问题。` }
  if (report.patterns.length === 0) return { kind: 'empty', title: '当前范围未发现这些模式', detail: '这只描述本机已捕获且已扫描的结构化记录。' }
  return { kind: 'results', title: '观察到可靠性模式', detail: `${report.patterns.length} 类模式，覆盖 ${report.coverage.scanned} 个会话。` }
}

export function coverageMessage(coverage) {
  const bits = [
    `已发现 ${coverage.discovered}`,
    `已扫描 ${coverage.scanned}`,
    `未读取 ${coverage.skipped}`,
    `尾部范围 ${coverage.partial}`,
    `受会话上限影响未扫描 ${coverage.unscanned}`,
  ]
  if (coverage.rawEvents > 0) bits.push(`raw 事件 ${coverage.rawEvents}（未识别 ${coverage.opaqueRawEvents ?? coverage.rawEvents}）`)
  if (coverage.truncatedEvents > 0) bits.push(`截断事件 ${coverage.truncatedEvents}`)
  if (coverage.decoderIssues > 0) bits.push(`解码提示 ${coverage.decoderIssues}`)
  if (coverage.sourceIntegrityIssues > 0) bits.push(`源文件完整性异常 ${coverage.sourceIntegrityIssues}`)
  return `${bits.join(' · ')}。未覆盖部分不能当作零问题；重试启动后无活动是暂时观察。`
}

export function evidenceHref(evidence) {
  if (!Number.isSafeInteger(evidence.seq) || evidence.seq < 0) throw new TypeError('evidence seq must be a non-negative safe integer')
  return `./?file=${encodeURIComponent(evidence.file)}&seq=${evidence.seq}`
}

function renderDimensions(dimensions) {
  return Object.entries(dimensions ?? {})
    .map(([key, value]) => `<span class="rel-dimension"><b>${escapeHtml(DIMENSION_LABEL[key] ?? key)}</b> ${escapeHtml(value)}</span>`)
    .join('')
}

export function renderPattern(pattern) {
  const name = RELIABILITY_KIND_LABEL[pattern.kind] ?? pattern.kind
  const title = `${RUNTIME_LABEL[pattern.runtime] ?? pattern.runtime} · ${name}`
  const provisional = pattern.kind === 'retry_started_no_activity'
    ? '<p class="rel-caveat">暂时观察：截至当前已读记录未观察到后续活动；后续日志可能改变此结果。</p>'
    : ''
  const outcomeNote = pattern.kind === 'tool_unknown'
    ? '<p class="rel-caveat">返回事件已读到，但日志没有可识别的成功/失败标记；无法判断执行结果。</p>'
    : ''
  const evidence = pattern.evidence.map((item) => {
    const href = escapeHtml(evidenceHref(item))
    const label = `${RUNTIME_LABEL[item.runtime] ?? item.runtime} · ${item.sessionId} · seq ${item.seq}`
    const through = item.observedThroughSeq === undefined ? '' : ` · 观察至 seq ${item.observedThroughSeq}`
    return `<li><span>${escapeHtml(label + through)}</span><div class="rel-evidence-actions"><a href="${href}">打开原事件</a><button class="pill-btn rel-capture" data-file="${escapeHtml(item.file)}" data-seq="${item.seq}">下载脱敏用例</button></div></li>`
  }).join('')
  return `<article class="rel-card" data-fingerprint="${escapeHtml(pattern.fingerprint)}">
    <div class="rel-card-head"><div><h2>${escapeHtml(title)}</h2><div class="rel-dimensions">${renderDimensions(pattern.dimensions)}</div></div>
    <div class="rel-counts"><b>${pattern.occurrenceCount}</b><span>次出现</span><b>${pattern.sessionCount}</b><span>个会话</span>${pattern.repeated ? '<em>跨会话重复</em>' : ''}</div></div>
    ${provisional}${outcomeNote}<details><summary>查看本机证据（最多 12 条）</summary><ul class="rel-evidence">${evidence || '<li>暂无可回链证据</li>'}</ul></details>
  </article>`
}

export function renderComparison(comparison) {
  const names = { new: '新增观察', increased: '记录增加', decreased: '记录减少', unchanged: '相同', not_observed: '当前未观察到' }
  const warnings = new Set(comparison.warnings ?? [])
  const sessionSetUnverified = warnings.has('session_set_unverified')
  const coverageIncompatible = warnings.has('coverage_incomplete') || warnings.has('coverage_mismatch')
  const notice = comparison.comparable
    ? '覆盖一致；下表只描述观察计数变化，不代表问题已修复。'
    : sessionSetUnverified && coverageIncompatible
      ? '请先确认两份快照来自同一批会话；同时覆盖不完整或不一致，不能据此判断回归通过或修复成功。'
      : sessionSetUnverified
        ? '请先确认两份快照来自同一批会话；未确认前不能比较观察记录数量。'
        : coverageIncompatible || warnings.size === 0
          ? '覆盖不完整或不一致，不能据此判断回归通过或修复成功。'
          : '快照无效或模式定义不兼容，不能据此判断回归通过或修复成功。'
  const rows = comparison.patterns.map((item) => `<tr><td>${escapeHtml(RUNTIME_LABEL[item.runtime] ?? item.runtime)} · ${escapeHtml(RELIABILITY_KIND_LABEL[item.kind] ?? item.kind)}<div class="rel-dimensions">${renderDimensions(item.dimensions)}</div></td><td>${item.beforeCount}</td><td>${item.afterCount}</td><td>${item.delta > 0 ? '+' : ''}${item.delta}</td><td>${escapeHtml(names[item.change] ?? item.change)}</td></tr>`).join('')
  return `<p class="rel-coverage" role="status">${notice}</p>${rows ? `<div class="rel-table-scroll"><table class="rel-table"><thead><tr><th>模式</th><th>之前</th><th>当前</th><th>变化</th><th>观察</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="rel-coverage">两份快照均无这些模式。</p>'}`
}
