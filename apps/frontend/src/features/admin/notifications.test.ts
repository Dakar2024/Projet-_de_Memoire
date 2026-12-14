import { describe, expect, it } from 'vitest'
import type { AccessRequest, AdminAuditEntry } from '@/shared/api/contracts'
import { MAX_NOTIFICATIONS, buildNotifications } from './notifications'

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
    const items = buildNotifications(
      [request('a', '2026-12-10T08:00:00Z')],
      [entry('e', 'user.activate', 'someone', '2026-12-12T08:00:00Z')],
      ADMIN_ID,
      null,
    )
    expect(items.map((item) => [item.id, item.unread])).toEqual([['audit-e', true], ['request-a', true]])
  })

  it('leaves out the admin’s own actions and sign-ups, already shown as requests', () => {
    const items = buildNotifications(
      [],
      [entry('mine', 'user.approve', ADMIN_ID, '2026-12-12T08:00:00Z'), entry('signup', 'user.register', 'x', '2026-12-12T09:00:00Z')],
      ADMIN_ID,
      null,
    )
    expect(items).toEqual([])
  })

  it('marks as read what arrived before the last visit', () => {
    const items = buildNotifications(
      [request('old', '2026-12-10T08:00:00Z'), request('new', '2026-12-12T08:00:00Z')],
      [],
      ADMIN_ID,
      '2026-12-11T00:00:00Z',
    )
    expect(items.find((item) => item.id === 'request-old')?.unread).toBe(false)
    expect(items.find((item) => item.id === 'request-new')?.unread).toBe(true)
  })

  it('keeps the panel short', () => {
    const many = Array.from({ length: 20 }, (_, i) => request(`r${i}`, `2026-12-${String(i + 1).padStart(2, '0')}T08:00:00Z`))
    expect(buildNotifications(many, [], ADMIN_ID, null)).toHaveLength(MAX_NOTIFICATIONS)
  })
})
