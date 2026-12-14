import type { AccessRequest, AdminAuditEntry } from '@/shared/api/contracts'

/** Browser-side "read" mark: notifications are derived from live data, so only the last visit is stored. */
export const NOTIFICATIONS_SEEN_KEY = 'genomica.admin.notifications-seen-at'
export const MAX_NOTIFICATIONS = 8

export type AdminNotification =
  | { kind: 'request'; id: string; email: string; name: string; createdAt: string; unread: boolean }
  | { kind: 'audit'; id: string; action: string; actorEmail: string | null; createdAt: string; unread: boolean }

/**
 * Waiting access requests, then what others did (sign-ups excepted: they are the requests), newest first.
 * The admin's own actions are left out: they need no telling. Unread when newer than the last "mark all as read".
 */
export function buildNotifications(
  requests: AccessRequest[],
  audit: AdminAuditEntry[],
  adminId: string,
  seenAt: string | null,
): AdminNotification[] {
  const seen = seenAt === null ? Number.NEGATIVE_INFINITY : Date.parse(seenAt)
  const fromRequests: AdminNotification[] = requests.map((request) => ({
    kind: 'request',
    id: `request-${request.id}`,
    email: request.email,
    name: request.fullName,
    createdAt: request.createdAt,
    unread: Date.parse(request.createdAt) > seen,
  }))
  const fromAudit: AdminNotification[] = audit
    .filter((entry) => entry.actorId !== adminId && entry.action !== 'user.register')
    .map((entry) => ({
      kind: 'audit',
      id: `audit-${entry.id}`,
      action: entry.action,
      actorEmail: entry.actorEmail,
      createdAt: entry.createdAt,
      unread: Date.parse(entry.createdAt) > seen,
    }))
  return [...fromRequests, ...fromAudit]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_NOTIFICATIONS)
}
