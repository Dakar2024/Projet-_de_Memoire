import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { AdminSettings, AdminUserStatus, MailboxKind } from '@/shared/api/contracts'
import {
  decideAccessRequestFn,
  deleteAdminUserFn,
  getAdminActivityFn,
  getAdminAnalyticsFn,
  getAdminDashboardFn,
  getAdminSettingsFn,
  getAdminUserFn,
  getDomainAccountsFn,
  listAccessRequestsFn,
  listAdminAuditFn,
  listAdminUsersFn,
  saveAdminSettingsFn,
  setAdminUserStatusFn,
  suspendDomainFn,
  updateAdminUserFn,
} from './server'

export type PeriodDays = 1 | 7 | 30 | 90 | 365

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
  status?: AdminUserStatus
  mailbox?: MailboxKind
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
export const pendingAccountsQuery = adminUsersQuery({ query: '', status: 'pending', limit: 100, offset: 0 })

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

/** Fetched on demand, right after a personal domain is removed from the allowed list. */
export const fetchDomainAccounts = (domain: string) => getDomainAccountsFn({ data: { domain } })

/** Colleagues already on the applicant's domain: context shown next to an access request. */
export const domainAccountsQuery = (domain: string) =>
  queryOptions({
    queryKey: ['admin', 'users', 'domain', domain],
    queryFn: () => fetchDomainAccounts(domain),
    staleTime: 60_000,
  })

export function useSuspendDomain() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (domain: string) => suspendDomainFn({ data: { domain } }),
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
