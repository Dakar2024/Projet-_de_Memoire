import { describe, expect, it } from 'vitest'
import type { AccessRequest } from '@/shared/api/contracts'
import { DASHBOARD_REQUEST_COUNT, oldestRequests } from './pending'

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

  it('fills the overview card by default', () => {
    const many = Array.from({ length: 6 }, (_, i) => request(`r${i}`, `2026-12-0${i + 1}T10:00:00Z`))
    expect(oldestRequests(many)).toHaveLength(DASHBOARD_REQUEST_COUNT)
  })
})
