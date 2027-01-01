export type RetryStatus = 'scheduled' | 'started' | 'activity_observed' | 'incomplete' | (string & {})
export type RetryEvidence = {
  seq: number
  t: number
  sourceSeq?: number
  type: string
}
export type RetryActivityEvidence = RetryEvidence & { activity: 'attempt' | 'message' | (string & {}) }
export type RetryFailure = { message?: string; code?: string | number; status?: number }
export type RetryRecord = {
  id: string
  session: string
  agent: string
  turn?: number
  step?: number
  retryId?: string
  retry?: number
  maxRetries?: number
  provider?: string
  mode?: string
  policyKey?: string
  delayMs?: number
  failure?: RetryFailure
  status: RetryStatus
  issues: string[]
  scheduled?: RetryEvidence
  started?: RetryEvidence
  activity?: RetryActivityEvidence
}
export type RetryResponse = {
  total: number
  records: RetryRecord[]
  coverage: 'full' | 'tail'
  loading: boolean
  notice: string
}
export function retryStatusLabel(status: string): string
export function retryActivityLabel(activity: string | undefined): string
export function retryRecordSummary(record: RetryRecord): {
  retryId: string
  retry: string
  maxRetries: string
  provider: string
  delay: string
  failure: string
  turn: string
  step: string
  session: string
  agent: string
  mode: string
  policyKey: string
}
export function retryRecordTitle(record: RetryRecord): string
export function retryContextFields(record: RetryRecord): Array<{ label: string; value: string }>
export function visibleRetryEvidence(record: RetryRecord, at: number): {
  scheduled?: RetryEvidence
  started?: RetryEvidence
  activity?: RetryActivityEvidence
}
export function retryStatusAt(record: RetryRecord, at: number): RetryStatus
export function retryMatchesQuery(record: RetryRecord, query: string, at: number): boolean
export function retryStateText(response: RetryResponse, error?: string, filtered?: boolean): string
export function retryCoverageText(response: RetryResponse): string
