import { createFileRoute } from '@tanstack/react-router'
import { ActivityPage } from '@/features/admin/components/ActivityPage'
import { adminActivityQuery } from '@/features/admin/hooks'

export const Route = createFileRoute('/$lang/admin/activity')({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminActivityQuery(30)),
  head: () => ({ meta: [{ title: 'Activité · Genomica' }] }),
  component: ActivityPage,
})
