import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { AdminSettings, AdminUserFilter, PresencePeriod } from '@/shared/api/contracts'
import {
  decideAccessRequestFn,
  deleteAdminUserFn,
  getAdminActivityFn,
  getAdminAnalyticsFn,
  getAdminDashboardFn,
  getAdminPresenceFn,
  getAdminSettingsFn,
  getAdminUserFn,
  listAccessRequestsFn,
  listAdminAuditFn,
  listAdminUsersFn,
  saveAdminSettingsFn,
  setAdminUserStatusFn,
  updateAdminUserFn,
} from './server'
import { NOTIFICATIONS_REFRESH_MS } from './notifications'

export type PeriodDays = 1 | 7 | 30 | 90 | 365

const BELL_AUDIT_LIMIT = 50

export const accessRequestsQuery = queryOptions({
  queryKey: ['admin', 'access-requests'],
  queryFn: () => listAccessRequestsFn(),
  staleTime: 0,
})

export const dashboardQuery = (days: PeriodDays) =>
  queryOptions({
    queryKey: ['admin', 'dashboard', days],
    queryFn: () => getAdminDashboardFn({ data: { days } }),
    staleTime: 30_000,
  })

export type AdminUserFilters = {
  query: string
  status?: AdminUserFilter
  limit: number
  offset: number
}

export const adminUsersQuery = (filters: AdminUserFilters) =>
  queryOptions({
    queryKey: ['admin', 'users', filters],
    queryFn: () => listAdminUsersFn({ data: filters }),
    staleTime: 15_000,
  })

/** Every account not yet active (e-mail, profile or review step); a page of 100 covers the expected sign-ups. */

export const adminUserQuery = (id: string) =>
  queryOptions({
    queryKey: ['admin', 'users', id],
    queryFn: () => getAdminUserFn({ data: { id } }),
    staleTime: 15_000,
  })

export const adminActivityQuery = (days: PeriodDays) =>
  queryOptions({
    queryKey: ['admin', 'activity', days],
    queryFn: () => getAdminActivityFn({ data: { days } }),
    staleTime: 30_000,
  })

/** The overview's connected-users chart; refreshed with the presence list. */
export const adminPresenceQuery = (period: PresencePeriod) =>
  queryOptions({
    queryKey: ['admin', 'presence', period],
    queryFn: () => getAdminPresenceFn({ data: { period } }),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })

/** Presence list of the overview: online now, or the latest offline visits. */
export const presenceListQuery = (status: 'online' | 'offline' | undefined) =>
  queryOptions({
    queryKey: ['admin', 'users', 'presence', status ?? 'all'],
    queryFn: () => listAdminUsersFn({ data: { query: '', status, limit: 6, offset: 0 } }),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })

export const adminAnalyticsQuery = (days: PeriodDays) =>
  queryOptions({
    queryKey: ['admin', 'analytics', days],
    queryFn: () => getAdminAnalyticsFn({ data: { days } }),
    staleTime: 30_000,
  })

export const adminAuditQuery = (limit: number, offset: number) =>
  queryOptions({
    queryKey: ['admin', 'audit', limit, offset],
    queryFn: () => listAdminAuditFn({ data: { limit, offset } }),
    staleTime: 30_000,
  })

// The app's default skips focus refetches; the bell needs them, plus polling, to stay current.
const BELL_REFRESH = { refetchInterval: NOTIFICATIONS_REFRESH_MS, refetchOnWindowFocus: true } as const

/** Waiting requests seen by the notification bell, refreshed on their own. */
export const bellRequestsQuery = queryOptions({ ...accessRequestsQuery, ...BELL_REFRESH })

/** Latest journal entries seen by the notification bell, refreshed on their own. */
export const bellAuditQuery = queryOptions({ ...adminAuditQuery(BELL_AUDIT_LIMIT, 0), ...BELL_REFRESH })

/** History tab of a user page: the journal entries about this account only. */
export const userAuditQuery = (userId: string) =>
  queryOptions({
    queryKey: ['admin', 'audit', 'user', userId],
    queryFn: () => listAdminAuditFn({ data: { limit: 100, offset: 0, target: userId } }),
    staleTime: 15_000,
  })

export const adminSettingsQuery = queryOptions({
  queryKey: ['admin', 'settings'],
  queryFn: () => getAdminSettingsFn(),
  staleTime: 30_000,
})

export function useDecideAccessRequest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { id: string; decision: 'approve' | 'reject'; reason?: string }) =>
      decideAccessRequestFn({ data }),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: accessRequestsQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ])
    },
  })
}

export function useUpdateAdminUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { id: string; dailyQuotaOverride: number | null }) => updateAdminUserFn({ data }),
    onSettled: () => invalidateAdminData(queryClient),
  })
}

export function useSetAdminUserStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { id: string; status: 'suspend' | 'activate' }) => setAdminUserStatusFn({ data }),
    onSettled: () => invalidateAdminData(queryClient),
  })
}

export function useDeleteAdminUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteAdminUserFn({ data: { id } }),
    onSettled: () => invalidateAdminData(queryClient),
  })
}

export function useSaveAdminSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: AdminSettings) => {
      const { updatedAt: _updatedAt, updatedBy: _updatedBy, ...settings } = data
      return saveAdminSettingsFn({ data: settings })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminSettingsQuery.queryKey }),
  })
}

function invalidateAdminData(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'activity'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
  ])
}
