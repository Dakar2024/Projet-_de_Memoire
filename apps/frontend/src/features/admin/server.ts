import { getCookie } from '@tanstack/react-start/server'
import { createServerFn } from '@tanstack/react-start'
import * as z from 'zod'
import type {
  AccessRequest,
  AdminActivityResponse,
  AdminAnalyticsResponse,
  AdminAuditResponse,
  AdminDashboardResponse,
  AdminSettings,
  AdminUserDetails,
  AdminUsersResponse,
  ApiErrorCode,
  DomainAccounts,
} from '@/shared/api/contracts'
import { USE_MOCKS, backendFetch, errorCode } from '@/shared/api/backend'
import {
  mockAccessRequests,
  mockAdminActivity,
  mockAdminAnalytics,
  mockAdminAudit,
  mockAdminDashboard,
  mockAdminDeleteUser,
  mockAdminGetSettings,
  mockAdminGetUser,
  mockAdminListUsers,
  mockAdminSaveSettings,
  mockAdminSetUserStatus,
  mockAdminUpdateUser,
  mockDecide,
  mockDomainAccounts,
  mockSuspendDomain,
  mockUserForToken,
} from '@/shared/mocks/auth-store'
import { MOCK_COOKIE } from '@/features/auth/server'

export type AdminResult = { ok: true } | { ok: false; code: ApiErrorCode }
export type AdminValueResult<T> = { ok: true; value: T } | { ok: false; code: ApiErrorCode }

const periodSchema = z.object({
  days: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).default(1),
})

const pageSchema = z.object({
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
})

const auditPageSchema = pageSchema.extend({ target: z.uuid().optional() })

const userListSchema = pageSchema.extend({
  query: z.string().trim().max(120).default(''),
  status: z.enum(['active', 'inactive', 'pending', 'suspended', 'rejected']).optional(),
  mailbox: z.enum(['personal', 'institutional']).optional(),
})

// Same pattern as DOMAIN_PATTERN in apps/backend/features/admin/schemas.py.
const domainSchema = z.object({
  domain: z.string().max(255).regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/),
})

const userIdSchema = z.object({ id: z.string().min(1).max(64) })

// Name, profession and institution are declared by the user: the admin only sets the quota.
const updateUserSchema = userIdSchema.extend({
  dailyQuotaOverride: z.number().int().min(0).max(100_000).nullable(),
})

const setUserStatusSchema = userIdSchema.extend({
  status: z.enum(['suspend', 'activate']),
})

const settingsSchema = z.object({
  registrationMode: z.enum(['admin_review', 'open_domains', 'invite_only']),
  allowedEmailDomains: z.array(z.string().trim().min(1).max(255)).max(100),
  defaultDailyQuota: z.number().int().min(0).max(100_000),
  monthlyBudgetUsd: z.number().min(0).max(1_000_000),
  conversationRetentionDays: z.number().int().min(1).max(36_500).nullable(),
  bannerMessage: z.string().trim().max(1000),
})

function mockAdminId(): string {
  const user = mockUserForToken(getCookie(MOCK_COOKIE))
  if (!user || user.role !== 'admin') throw new Error('Forbidden: administrator access required')
  return user.id
}

function requireMockAdmin(): void {
  if (USE_MOCKS) mockAdminId()
}

export const listAccessRequestsFn = createServerFn({ method: 'GET' })
  .handler(async (): Promise<AccessRequest[]> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAccessRequests()
    const response = await backendFetch('/api/admin/requests', { method: 'GET' })
    if (!response.ok) throw new Error(`admin/requests: ${response.status}`)
    return (await response.json()) as AccessRequest[]
  })

const decisionSchema = z.object({
  id: z.uuid().or(z.string().min(1).max(64)),
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(1000).optional(),
})

export const decideAccessRequestFn = createServerFn({ method: 'POST' })
  .inputValidator(decisionSchema)
  .handler(async ({ data }): Promise<AdminResult> => {
    if (USE_MOCKS) {
      const result = mockDecide(data.id, data.decision, mockAdminId())
      return result.ok ? { ok: true } : result
    }
    const path = `/api/admin/requests/${encodeURIComponent(data.id)}/${data.decision}`
    const response = await backendFetch(path, {
      method: 'POST',
      json: data.decision === 'reject' ? { reason: data.reason ?? '' } : undefined,
    })
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

export const getAdminDashboardFn = createServerFn({ method: 'GET' })
  .inputValidator(periodSchema)
  .handler(async ({ data }): Promise<AdminDashboardResponse> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAdminDashboard(data.days)
    const response = await backendFetch(`/api/admin/dashboard?days=${data.days}`, { method: 'GET' })
    if (!response.ok) throw new Error(`admin/dashboard: ${response.status}`)
    return (await response.json()) as AdminDashboardResponse
  })

export const listAdminUsersFn = createServerFn({ method: 'GET' })
  .inputValidator(userListSchema)
  .handler(async ({ data }): Promise<AdminUsersResponse> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAdminListUsers(data)
    const params = new URLSearchParams({
      query: data.query,
      limit: String(data.limit),
      offset: String(data.offset),
    })
    if (data.status) params.set('status', data.status)
    if (data.mailbox) params.set('mailbox', data.mailbox)
    const response = await backendFetch(`/api/admin/users?${params}`, { method: 'GET' })
    if (!response.ok) throw new Error(`admin/users: ${response.status}`)
    return (await response.json()) as AdminUsersResponse
  })

export const getAdminUserFn = createServerFn({ method: 'GET' })
  .inputValidator(userIdSchema)
  .handler(async ({ data }): Promise<AdminUserDetails | null> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAdminGetUser(data.id)
    const response = await backendFetch(`/api/admin/users/${encodeURIComponent(data.id)}`, { method: 'GET' })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`admin/user: ${response.status}`)
    return (await response.json()) as AdminUserDetails
  })

export const updateAdminUserFn = createServerFn({ method: 'POST' })
  .inputValidator(updateUserSchema)
  .handler(async ({ data }): Promise<AdminResult> => {
    if (USE_MOCKS) {
      const { id, ...updates } = data
      const result = mockAdminUpdateUser(id, updates, mockAdminId())
      return result.ok ? { ok: true } : result
    }
    const { id, ...body } = data
    const response = await backendFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      json: body,
    })
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

export const setAdminUserStatusFn = createServerFn({ method: 'POST' })
  .inputValidator(setUserStatusSchema)
  .handler(async ({ data }): Promise<AdminResult> => {
    if (USE_MOCKS) {
      const result = mockAdminSetUserStatus(data.id, data.status, mockAdminId())
      return result.ok ? { ok: true } : result
    }
    const response = await backendFetch(
      `/api/admin/users/${encodeURIComponent(data.id)}/${data.status}`,
      { method: 'POST' },
    )
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

export const deleteAdminUserFn = createServerFn({ method: 'POST' })
  .inputValidator(userIdSchema)
  .handler(async ({ data }): Promise<AdminResult> => {
    if (USE_MOCKS) {
      const result = mockAdminDeleteUser(data.id, mockAdminId())
      return result.ok ? { ok: true } : result
    }
    const response = await backendFetch(`/api/admin/users/${encodeURIComponent(data.id)}`, { method: 'DELETE' })
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

export const getAdminActivityFn = createServerFn({ method: 'GET' })
  .inputValidator(periodSchema)
  .handler(async ({ data }): Promise<AdminActivityResponse> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAdminActivity(data.days)
    const response = await backendFetch(`/api/admin/activity?days=${data.days}`, { method: 'GET' })
    if (!response.ok) throw new Error(`admin/activity: ${response.status}`)
    return (await response.json()) as AdminActivityResponse
  })

export const getAdminAnalyticsFn = createServerFn({ method: 'GET' })
  .inputValidator(periodSchema)
  .handler(async ({ data }): Promise<AdminAnalyticsResponse> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAdminAnalytics(data.days)
    const response = await backendFetch(`/api/admin/analytics?days=${data.days}`, { method: 'GET' })
    if (!response.ok) throw new Error(`admin/analytics: ${response.status}`)
    return (await response.json()) as AdminAnalyticsResponse
  })

export const listAdminAuditFn = createServerFn({ method: 'GET' })
  .inputValidator(auditPageSchema)
  .handler(async ({ data }): Promise<AdminAuditResponse> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAdminAudit(data)
    const params = new URLSearchParams({ limit: String(data.limit), offset: String(data.offset) })
    if (data.target) params.set('target', data.target)
    const response = await backendFetch(`/api/admin/audit?${params}`, { method: 'GET' })
    if (!response.ok) throw new Error(`admin/audit: ${response.status}`)
    return (await response.json()) as AdminAuditResponse
  })

export const getAdminSettingsFn = createServerFn({ method: 'GET' })
  .handler(async (): Promise<AdminSettings> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockAdminGetSettings()
    const response = await backendFetch('/api/admin/settings', { method: 'GET' })
    if (!response.ok) throw new Error(`admin/settings: ${response.status}`)
    return (await response.json()) as AdminSettings
  })

export const saveAdminSettingsFn = createServerFn({ method: 'POST' })
  .inputValidator(settingsSchema)
  .handler(async ({ data }): Promise<AdminResult> => {
    if (USE_MOCKS) {
      mockAdminSaveSettings(data, mockAdminId())
      return { ok: true }
    }
    const response = await backendFetch('/api/admin/settings', { method: 'PATCH', json: data })
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

/** How many accounts still use a personal domain the admin just closed. */
export const getDomainAccountsFn = createServerFn({ method: 'GET' })
  .inputValidator(domainSchema)
  .handler(async ({ data }): Promise<DomainAccounts> => {
    requireMockAdmin()
    if (USE_MOCKS) return mockDomainAccounts(data.domain)
    const response = await backendFetch(`/api/admin/domains/${encodeURIComponent(data.domain)}/accounts`, {
      method: 'GET',
    })
    if (!response.ok) throw new Error(`admin/domains: ${response.status}`)
    return (await response.json()) as DomainAccounts
  })

/** Suspends the active accounts of a closed personal domain; only on the admin's explicit choice. */
export const suspendDomainFn = createServerFn({ method: 'POST' })
  .inputValidator(domainSchema)
  .handler(async ({ data }): Promise<AdminValueResult<number>> => {
    if (USE_MOCKS) return mockSuspendDomain(data.domain, mockAdminId())
    const response = await backendFetch(`/api/admin/domains/${encodeURIComponent(data.domain)}/suspend`, {
      method: 'POST',
    })
    if (!response.ok) return { ok: false, code: await errorCode(response) }
    return { ok: true, value: ((await response.json()) as { suspended: number }).suspended }
  })
