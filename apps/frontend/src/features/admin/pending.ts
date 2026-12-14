import type { AccessRequest } from '@/shared/api/contracts'

/** Requests shown on the overview: three rows fit the "to decide" card of the mock-up. */
export const DASHBOARD_REQUEST_COUNT = 3

/** Oldest pending requests first, at most `count`: they have waited longest. */
export function oldestRequests(requests: AccessRequest[], count = DASHBOARD_REQUEST_COUNT): AccessRequest[] {
  return [...requests].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, count)
}
