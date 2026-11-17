import { createFileRoute } from '@tanstack/react-router'
import { AnalyticsPage } from '@/features/admin/components/AnalyticsPage'
import { adminAnalyticsQuery } from '@/features/admin/hooks'

export const Route = createFileRoute('/$lang/admin/analytics')({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminAnalyticsQuery(30)),
  head: () => ({ meta: [{ title: 'Analytique · Genomica' }] }),
  component: AnalyticsPage,
})
