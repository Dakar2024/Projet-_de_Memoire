import { describe, expect, it } from 'vitest'
import type { AccessRequest } from '@/shared/api/contracts'
import { oldestRequests, waitingDays } from './pending'

const request = (id: string, createdAt: string): AccessRequest => ({
  id,
  email: `${id}@chu.example`,
  fullName: id,
  profession: null,
  organization: null,
  intendedUse: null,
  emailVerifiedAt: null,
  createdAt,
})

describe('oldestRequests', () => {
  it('puts the longest wait first and keeps only the first ones', () => {
    const requests = [
      request('b', '2026-12-05T10:00:00Z'),
      request('a', '2026-12-01T10:00:00Z'),
      request('c', '2026-12-06T10:00:00Z'),
    ]
    expect(oldestRequests(requests, 2).map((r) => r.id)).toEqual(['a', 'b'])
  })
})

describe('waitingDays', () => {
  const now = Date.parse('2026-12-07T12:00:00Z')

  it('counts whole days since the request', () => {
    expect(waitingDays('2026-12-07T08:00:00Z', now)).toBe(0)
    expect(waitingDays('2026-12-04T11:00:00Z', now)).toBe(3)
  })

  it('never goes negative when the browser clock is behind', () => {
    expect(waitingDays('2026-12-08T00:00:00Z', now)).toBe(0)
  })
})
