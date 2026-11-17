import { createFileRoute } from '@tanstack/react-router'
import { adminSettingsQuery } from '@/features/admin/hooks'
import { AdminSettingsPage } from '@/features/admin/components/AdminSettings'

export const Route = createFileRoute('/$lang/admin/settings')({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminSettingsQuery),
  head: () => ({ meta: [{ title: 'Paramètres · Genomica' }] }),
  component: AdminSettingsPage,
})
