import { createFileRoute } from '@tanstack/react-router'
import { adminAuditQuery } from '@/features/admin/hooks'
import { AuditPage } from '@/features/admin/components/AuditPage'

export const Route = createFileRoute('/$lang/admin/audit')({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminAuditQuery(50, 0)),
  head: () => ({ meta: [{ title: 'Journal d’activité · Genomica' }] }),
  component: AuditPage,
})
