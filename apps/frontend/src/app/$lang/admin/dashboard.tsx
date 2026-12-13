import { createFileRoute } from '@tanstack/react-router'
import { AdminDashboard } from '@/features/admin/components/AdminDashboard'
import { accessRequestsQuery, adminAnalyticsQuery, dashboardQuery } from '@/features/admin/hooks'

export const Route = createFileRoute('/$lang/admin/dashboard')({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(dashboardQuery(1)),
      context.queryClient.ensureQueryData(accessRequestsQuery),
      context.queryClient.ensureQueryData(adminAnalyticsQuery(1)),
    ]),
  head: () => ({ meta: [{ title: 'Tableau de bord · Genomica' }] }),
  component: AdminDashboard,
})
