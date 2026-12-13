import type { AccessRequest } from '@/shared/api/contracts'

/** Requests shown on the dashboard: the oldest first, since they have waited longest. */
export const DASHBOARD_REQUEST_COUNT = 5
/** From this wait the request is flagged: a professional waiting more than a few days may give up. */
export const LONG_WAIT_DAYS = 3
const DAY_MS = 86_400_000

/** Oldest pending requests first, at most `count`. */
export function oldestRequests(requests: AccessRequest[], count = DASHBOARD_REQUEST_COUNT): AccessRequest[] {
  return [...requests].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, count)
}

/** Whole days elapsed since the request, never negative (clock skew between server and browser). */
export function waitingDays(createdAt: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(createdAt)) / DAY_MS))
}
