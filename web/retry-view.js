const STATUS_LABELS = {
  scheduled: '已调度，未观察到启动',
  started: '已启动，未观察到后续模型活动',
  activity_observed: '已观察到后续模型活动',
  incomplete: '证据不完整或存在歧义',
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character])

const unknown = (value) => value === undefined || value === null || value === ''
const formatDelay = (value) => `${Number(Number(value).toFixed(1))}ms`

export function retryStatusLabel(status) {
  return STATUS_LABELS[status] ?? '诊断阶段未知'
}

export function retryActivityLabel(activity) {
  if (activity === 'attempt') return '观察到后续 attempt'
  if (activity === 'message') return '观察到后续 message'
  return '后续活动类型未知'
}

export function retryRecordSummary(record) {
  const failure = record.failure?.message ?? record.failure?.code ?? record.failure?.status
  return {
    retryId: unknown(record.retryId) ? '未知 retryId' : escapeHtml(record.retryId),
    retry: unknown(record.retry) ? '未知次数' : `第 ${escapeHtml(record.retry)} 次`,
    maxRetries: unknown(record.maxRetries) ? '未知上限' : `共 ${escapeHtml(record.maxRetries)} 次`,
    provider: unknown(record.provider) ? '未知 provider' : escapeHtml(record.provider),
    delay: unknown(record.delayMs) ? '未知等待时间' : formatDelay(record.delayMs),
    failure: unknown(failure) ? '未知失败信息' : escapeHtml(failure),
    turn: unknown(record.turn) ? '未知 turn' : escapeHtml(record.turn),
    step: unknown(record.step) ? '未知 step' : escapeHtml(record.step),
    session: unknown(record.session) ? '未知 session' : escapeHtml(record.session),
    agent: unknown(record.agent) ? '未知 agent' : escapeHtml(record.agent),
    mode: unknown(record.mode) ? '未知模式' : escapeHtml(record.mode),
    policyKey: unknown(record.policyKey) ? '未知策略' : escapeHtml(record.policyKey),
  }
}

export function retryRecordTitle(record) {
  const count = unknown(record.retry)
    ? '重试次数未知'
    : unknown(record.maxRetries)
      ? `第 ${escapeHtml(record.retry)} 次重试`
      : `第 ${escapeHtml(record.retry)}/${escapeHtml(record.maxRetries)} 次重试`
  const provider = unknown(record.provider) ? '未知 provider' : escapeHtml(record.provider)
  return `${count} · ${provider}`
}

export function retryContextFields(record) {
  const summary = retryRecordSummary(record)
  return [
    { label: '重试 ID', value: summary.retryId },
    { label: '会话', value: summary.session },
    { label: 'Agent', value: summary.agent },
    { label: 'Turn', value: summary.turn },
    { label: 'Step', value: summary.step },
  ]
}

/** 给 UI 二次设防：API 负责 at 查询，证据行仍按回放头过滤。 */
export function visibleRetryEvidence(record, at) {
  const visible = (evidence) => evidence && Number.isFinite(evidence.t) && evidence.t <= at ? evidence : undefined
  return {
    scheduled: visible(record.scheduled),
    started: visible(record.started),
    activity: visible(record.activity),
  }
}

export function retryStatusAt(record, at) {
  const visible = visibleRetryEvidence(record, at)
  const hasLaterEvidence = [record.scheduled, record.started, record.activity]
    .some((evidence) => evidence && Number.isFinite(evidence.t) && evidence.t > at)
  if (!hasLaterEvidence && record.status === 'incomplete') return 'incomplete'
  if (visible.activity) return 'activity_observed'
  if (visible.started) return 'started'
  if (visible.scheduled) return 'scheduled'
  return 'incomplete'
}

export function retryMatchesQuery(record, query, at) {
  const needle = String(query ?? '').trim().toLocaleLowerCase()
  if (!needle) return true
  const failure = record.failure?.message ?? record.failure?.code ?? record.failure?.status ?? ''
  const context = retryContextFields(record).flatMap(({ label, value }) => [label, `${label} ${value}`])
  const status = retryStatusAt(record, at)
  const fields = [
    retryRecordTitle(record), record.id, record.retryId, record.retry, record.maxRetries,
    record.provider, record.delayMs, failure, record.mode, record.policyKey,
    record.session, record.agent, record.turn, record.step,
    status, retryStatusLabel(status), ...context, ...record.issues,
  ]
  return fields.some((value) => String(value ?? '').toLocaleLowerCase().includes(needle))
}

export function retryStateText(response, error, filtered = false) {
  if (error) return String(error)
  if (response.loading) return '正在读取重试证据…'
  if (filtered) return '没有匹配的重试记录'
  if (response.records.length === 0) return '当前已捕获记录中没有 DSH 重试证据'
  return ''
}

export function retryCoverageText(response) {
  const notice = String(response.notice ?? '').trim()
  if (response.coverage === 'tail') return notice ? `范围受限：${notice}` : '范围受限：仅读取了会话尾部'
  return notice
}
