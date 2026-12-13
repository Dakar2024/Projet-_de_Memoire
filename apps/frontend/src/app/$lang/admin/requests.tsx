import { createFileRoute } from '@tanstack/react-router'
import { AccessRequests } from '@/features/admin/components/AccessRequests'
import { accessRequestsQuery, adminAuditQuery, pendingAccountsQuery } from '@/features/admin/hooks'

export const Route = createFileRoute('/$lang/admin/requests')({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(accessRequestsQuery),
      context.queryClient.ensureQueryData(adminAuditQuery(100, 0)),
      context.queryClient.ensureQueryData(pendingAccountsQuery),
    ])
  },
  head: () => ({ meta: [{ title: 'Demandes d’accès · Genomica' }] }),
  component: AccessRequests,
})
