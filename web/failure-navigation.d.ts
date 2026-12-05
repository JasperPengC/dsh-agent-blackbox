import type { Event } from '../src/schema.ts'

export type FailureNavigationState = {
  count: number
  index: number | null
  seq: number | null
  busy: boolean
  previous: boolean
  next: boolean
}
export function createFailureNavigation(
  request: (path: string) => Promise<{ count: number; index: number | null; event: Event | null }>,
  onChange?: (state: FailureNavigationState) => void,
): {
  readonly state: FailureNavigationState
  reset(count?: number): void
  context(seq: number, position?: { previous: boolean; next: boolean }): void
  refresh(count: number, rebuild?: boolean): void
  navigate(direction: 'first' | 'next' | 'previous'): Promise<Event | null>
}
