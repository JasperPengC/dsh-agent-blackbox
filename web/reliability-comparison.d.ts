export type ReliabilitySnapshotKind = 'tool_failure' | 'tool_unknown' | 'retry_incomplete' | 'retry_started_no_activity'
export type ReliabilitySnapshotDimensions = {
  tool?: string
  provider?: string
  failureCode?: string
  failureStatus?: number | 'other'
  retryIssue?: 'missing_phase' | 'duplicate_phase' | 'phase_mismatch' | 'invalid_sequence' | 'invalid_metadata' | 'other'
}
export type ReliabilitySnapshotPattern = {
  fingerprint: string
  kind: ReliabilitySnapshotKind
  runtime: 'dsh' | 'claude-code' | 'codex'
  dimensions: ReliabilitySnapshotDimensions
  occurrenceCount: number
  sessionCount: number
  repeated: boolean
}
export type ReliabilitySnapshotCoverage = {
  discovered: number
  scanned: number
  skipped: number
  partial: number
  unscanned: number
  full: number
  tail: number
  rawEvents: number
  opaqueRawEvents: number
  truncatedEvents: number
  decoderIssues: number
  sourceIntegrityIssues: number
  warnings: string[]
}
export type ReliabilitySnapshot = { schemaVersion: 3; patterns: ReliabilitySnapshotPattern[]; coverage: ReliabilitySnapshotCoverage }
export type ReliabilityChange = 'new' | 'increased' | 'decreased' | 'unchanged' | 'not_observed'
export type ReliabilityComparisonPattern = Pick<ReliabilitySnapshotPattern, 'fingerprint' | 'kind' | 'runtime' | 'dimensions'> & {
  beforeCount: number
  afterCount: number
  delta: number
  beforeSessionCount: number
  afterSessionCount: number
  sessionDelta: number
  change: ReliabilityChange
}
export type ReliabilityComparison = {
  schemaVersion: 1
  comparable: boolean
  warnings: string[]
  patterns: ReliabilityComparisonPattern[]
  summary: Record<ReliabilityChange, number>
  beforeCoverage: ReliabilitySnapshotCoverage | null
  afterCoverage: ReliabilitySnapshotCoverage | null
}
export function toReliabilitySnapshot(report: unknown): ReliabilitySnapshot
export function parseReliabilitySnapshot(value: unknown): ReliabilitySnapshot
export function compareReliabilitySnapshots(before: unknown, after: unknown, options?: { sameSessionSet?: boolean }): ReliabilityComparison
