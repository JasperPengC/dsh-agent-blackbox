import { normalizedFailureCode, normalizedFailureStatus, normalizedProvider, normalizedTool } from './reliability-labels.js'

const KINDS = new Set(['tool_failure', 'tool_unknown', 'retry_incomplete', 'retry_started_no_activity'])
const RUNTIMES = new Set(['dsh', 'claude-code', 'codex'])
const RETRY_ISSUES = new Set(['missing_phase', 'duplicate_phase', 'phase_mismatch', 'invalid_sequence', 'invalid_metadata', 'other'])
const COVERAGE_KEYS = ['discovered', 'scanned', 'skipped', 'partial', 'unscanned', 'full', 'tail', 'rawEvents', 'opaqueRawEvents', 'truncatedEvents', 'decoderIssues', 'sourceIntegrityIssues']
const COVERAGE_WARNINGS = new Set(['partial_tail_unread_head', 'some_sessions_unreadable', 'session_limit_reached', 'opaque_raw_events_present', 'truncated_events_present', 'decoder_issues_present', 'source_integrity_incomplete', 'other'])
const DIMENSIONS = { tool: normalizedTool, provider: normalizedProvider, failureCode: normalizedFailureCode, failureStatus: normalizedFailureStatus }
const PATTERN_KEYS = ['fingerprint', 'kind', 'runtime', 'dimensions', 'occurrenceCount', 'sessionCount', 'repeated']
const MAX_PATTERNS = 10000

function invalid() {
  throw new Error('无效的可靠性快照。')
}

function record(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid()
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) invalid()
  return value
}

function exactKeys(value, allowed, required = allowed) {
  const keys = Object.keys(record(value))
  if (keys.some((key) => !allowed.includes(key)) || required.some((key) => !Object.hasOwn(value, key))) invalid()
}

function count(value, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) invalid()
  return value
}

function dimensionsOf(value, strict) {
  const source = record(value)
  if (strict) exactKeys(source, [...Object.keys(DIMENSIONS), 'retryIssue'], [])
  const result = {}
  for (const [key, normalize] of Object.entries(DIMENSIONS)) {
    if (!Object.hasOwn(source, key)) continue
    const normalized = key === 'failureStatus' && source[key] === 'other' ? 'other' : normalize(source[key])
    if (strict && (normalized === undefined || normalized !== source[key])) invalid()
    if (normalized !== undefined) result[key] = normalized
  }
  if (Object.hasOwn(source, 'retryIssue')) {
    if (strict && !RETRY_ISSUES.has(source.retryIssue)) invalid()
    result.retryIssue = RETRY_ISSUES.has(source.retryIssue) ? source.retryIssue : 'other'
  }
  return result
}

function coverageOf(value, strict) {
  const source = record(value)
  if (strict) exactKeys(source, [...COVERAGE_KEYS, 'warnings'])
  const result = {}
  for (const key of COVERAGE_KEYS) result[key] = count(source[key])
  if (result.opaqueRawEvents > result.rawEvents) invalid()
  if (result.scanned !== result.full + result.tail || result.partial !== result.tail || result.discovered !== result.scanned + result.skipped + result.unscanned) invalid()
  if (!Array.isArray(source.warnings) || source.warnings.length > 32 || Object.keys(source.warnings).length !== source.warnings.length) invalid()
  if (strict && source.warnings.some((warning) => !COVERAGE_WARNINGS.has(warning))) invalid()
  result.warnings = [...new Set(source.warnings.map((warning) => COVERAGE_WARNINGS.has(warning) ? warning : 'other'))].sort()
  if (strict && result.warnings.length !== source.warnings.length) invalid()
  return result
}

function patternOf(value, strict) {
  const source = record(value)
  if (strict) exactKeys(source, PATTERN_KEYS)
  if (typeof source.fingerprint !== 'string' || !/^rp-[0-9a-f]{32}$/.test(source.fingerprint)) invalid()
  if (!KINDS.has(source.kind) || !RUNTIMES.has(source.runtime)) invalid()
  const occurrenceCount = count(source.occurrenceCount, 1)
  const sessionCount = count(source.sessionCount, 1)
  if (sessionCount > occurrenceCount || source.repeated !== (sessionCount >= 2)) invalid()
  return {
    fingerprint: source.fingerprint,
    kind: source.kind,
    runtime: source.runtime,
    dimensions: dimensionsOf(source.dimensions, strict),
    occurrenceCount,
    sessionCount,
    repeated: source.repeated,
  }
}

function snapshotOf(value, strict) {
  const source = record(value)
  if (strict) {
    exactKeys(source, ['schemaVersion', 'patterns', 'coverage'])
    if (source.schemaVersion !== 3) invalid()
  }
  if (!Array.isArray(source.patterns) || source.patterns.length > MAX_PATTERNS || Object.keys(source.patterns).length !== source.patterns.length) invalid()
  const patterns = source.patterns.map((pattern) => patternOf(pattern, strict)).sort((a, b) => a.fingerprint < b.fingerprint ? -1 : a.fingerprint > b.fingerprint ? 1 : 0)
  if (new Set(patterns.map((pattern) => pattern.fingerprint)).size !== patterns.length) invalid()
  return { schemaVersion: 3, patterns, coverage: coverageOf(source.coverage, strict) }
}

/** Export anonymous snapshot schema v3; opaqueRawEvents excludes only allowlisted DSH metadata markers. */
export function toReliabilitySnapshot(report) {
  return snapshotOf(report, false)
}

/** Parse a decoded JSON value and reject every field outside snapshot schema v3. */
export function parseReliabilitySnapshot(value) {
  return snapshotOf(value, true)
}

function complete(coverage) {
  return coverage.scanned === coverage.discovered && coverage.full === coverage.scanned && coverage.warnings.length === 0 &&
    ['skipped', 'partial', 'unscanned', 'tail', 'opaqueRawEvents', 'truncatedEvents', 'decoderIssues', 'sourceIntegrityIssues'].every((key) => coverage[key] === 0)
}

function sameIdentity(before, after) {
  return before.kind === after.kind && before.runtime === after.runtime && JSON.stringify(before.dimensions) === JSON.stringify(after.dimensions)
}

/** Differences are observations only. Coverage must be complete and identical. */
export function compareReliabilitySnapshots(before, after, options = {}) {
  const warnings = []
  let baseline = null
  let candidate = null
  try { baseline = parseReliabilitySnapshot(before) } catch { warnings.push('invalid_before_snapshot') }
  try { candidate = parseReliabilitySnapshot(after) } catch { warnings.push('invalid_after_snapshot') }
  const summary = { new: 0, increased: 0, decreased: 0, unchanged: 0, not_observed: 0 }
  const result = { schemaVersion: 1, comparable: false, warnings, patterns: [], summary, beforeCoverage: baseline?.coverage ?? null, afterCoverage: candidate?.coverage ?? null }
  if (!baseline || !candidate) return result
  if (options.sameSessionSet !== true) warnings.push('session_set_unverified')
  if (!complete(baseline.coverage) || !complete(candidate.coverage)) warnings.push('coverage_incomplete')
  if (JSON.stringify(baseline.coverage) !== JSON.stringify(candidate.coverage)) warnings.push('coverage_mismatch')
  const beforeById = new Map(baseline.patterns.map((pattern) => [pattern.fingerprint, pattern]))
  const afterById = new Map(candidate.patterns.map((pattern) => [pattern.fingerprint, pattern]))
  const fingerprints = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort()
  for (const fingerprint of fingerprints) {
    const a = beforeById.get(fingerprint)
    const b = afterById.get(fingerprint)
    const identity = b ?? a
    if (a && b && !sameIdentity(a, b) && !warnings.includes('pattern_identity_mismatch')) warnings.push('pattern_identity_mismatch')
    const beforeCount = a?.occurrenceCount ?? 0
    const afterCount = b?.occurrenceCount ?? 0
    const beforeSessionCount = a?.sessionCount ?? 0
    const afterSessionCount = b?.sessionCount ?? 0
    const change = !a ? 'new' : !b ? 'not_observed' : afterCount > beforeCount ? 'increased' : afterCount < beforeCount ? 'decreased' : 'unchanged'
    summary[change]++
    result.patterns.push({ fingerprint, kind: identity.kind, runtime: identity.runtime, dimensions: identity.dimensions, beforeCount, afterCount, delta: afterCount - beforeCount, beforeSessionCount, afterSessionCount, sessionDelta: afterSessionCount - beforeSessionCount, change })
  }
  result.comparable = warnings.length === 0
  return result
}
