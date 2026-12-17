import { describe, expect, it } from 'vitest'
import type { AccessRequest, AdminAuditEntry } from '@/shared/api/contracts'
import { bellAuditQuery, bellRequestsQuery } from './hooks'
import { MAX_NOTIFICATIONS, NOTIFICATIONS_REFRESH_MS, buildNotifications } from './notifications'

const ADMIN_ID = 'admin'

const request = (id: string, createdAt: string): AccessRequest => ({
  id,
  email: `${id}@example.org`,
  fullName: '',
  profession: null,
  organization: null,
  intendedUse: null,
  emailVerifiedAt: null,
  createdAt,
})

const entry = (id: string, action: string, actorId: string | null, createdAt: string): AdminAuditEntry => ({
  id,
  actorId,
  actorEmail: actorId ? `${actorId}@example.org` : null,
  action,
  targetType: 'user',
  targetId: null,
  details: {},
  createdAt,
})

describe('buildNotifications', () => {
  it('lists requests and others’ actions newest first, all unread before any visit', () => {
    const { shown: items } = buildNotifications(
      [request('a', '2026-12-10T08:00:00Z')],
      [entry('e', 'user.activate', 'someone', '2026-12-12T08:00:00Z')],
      ADMIN_ID,
      null,
    )
    expect(items.map((item) => [item.id, item.unread])).toEqual([['audit-e', true], ['request-a', true]])
  })

  it('leaves out the admin’s own actions and sign-ups, already shown as requests', () => {
    const { shown: items } = buildNotifications(
      [],
      [entry('mine', 'user.approve', ADMIN_ID, '2026-12-12T08:00:00Z'), entry('signup', 'user.register', 'x', '2026-12-12T09:00:00Z')],
      ADMIN_ID,
      null,
    )
    expect(items).toEqual([])
  })

  it('marks as read what arrived before the last visit', () => {
    const { shown: items } = buildNotifications(
      [request('old', '2026-12-10T08:00:00Z'), request('new', '2026-12-12T08:00:00Z')],
      [],
      ADMIN_ID,
      '2026-12-11T00:00:00Z',
    )
    expect(items.find((item) => item.id === 'request-old')?.unread).toBe(false)
    expect(items.find((item) => item.id === 'request-new')?.unread).toBe(true)
  })

  it('keeps the panel short but counts every unread notification on the bell', () => {
    const many = Array.from({ length: 20 }, (_, i) => request(`r${i}`, `2026-12-${String(i + 1).padStart(2, '0')}T08:00:00Z`))
    const { shown, unread } = buildNotifications(many, [], ADMIN_ID, null)
    expect(shown).toHaveLength(MAX_NOTIFICATIONS)
    expect(unread).toBe(20)
  })
})

describe('bell queries', () => {
  it('refresh on their own, so the count follows new requests without a page reload', () => {
    for (const query of [bellRequestsQuery, bellAuditQuery]) {
      expect(query.refetchInterval).toBe(NOTIFICATIONS_REFRESH_MS)
      expect(query.refetchOnWindowFocus).toBe(true)
    }
  })
})
