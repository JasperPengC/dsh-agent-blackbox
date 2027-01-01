export type ReliabilityViewEvidence = {
  runtime: string
  sessionId: string
  file: string
  kind: string
  seq: number
  observedThroughSeq?: number
  provisional?: boolean
}

export type ReliabilityViewPattern = {
  fingerprint: string
  runtime: string
  kind: string
  occurrenceCount: number
  sessionCount: number
  repeated: boolean
  dimensions: Record<string, unknown>
  evidence: ReliabilityViewEvidence[]
}

export function escapeHtml(value: unknown): string
export function filterPatterns(patterns: ReliabilityViewPattern[], filters?: { runtime?: string; kind?: string; repeatedOnly?: boolean }): ReliabilityViewPattern[]
export function pageState(report: { patterns: ReliabilityViewPattern[]; coverage: Record<string, unknown> } | undefined, loading: boolean, error?: string | null): { kind: string; title: string; detail: string }
export function coverageMessage(coverage: Record<string, number>): string
export function evidenceHref(evidence: Pick<ReliabilityViewEvidence, 'file' | 'seq'>): string
export function renderPattern(pattern: ReliabilityViewPattern): string
export function renderComparison(comparison: import('./reliability-comparison.js').ReliabilityComparison): string
