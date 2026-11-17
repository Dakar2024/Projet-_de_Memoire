import { createFileRoute } from '@tanstack/react-router'
import { AdminDashboard } from '@/features/admin/components/AdminDashboard'
import { dashboardQuery } from '@/features/admin/hooks'

export const Route = createFileRoute('/$lang/admin/dashboard')({
  loader: ({ context }) => context.queryClient.ensureQueryData(dashboardQuery(30)),
  head: () => ({ meta: [{ title: 'Tableau de bord · Genomica' }] }),
  component: AdminDashboard,
})
