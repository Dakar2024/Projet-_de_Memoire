import { createFileRoute } from '@tanstack/react-router'
import * as z from 'zod'
import { AccessRequests } from '@/features/admin/components/AccessRequests'
import { accessRequestsQuery, adminAuditQuery } from '@/features/admin/hooks'

export const Route = createFileRoute('/$lang/admin/requests')({
  // `?user=` comes from the admin notification e-mail: it opens that request first.
  validateSearch: z.object({ user: z.uuid().optional().catch(undefined) }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(accessRequestsQuery),
      context.queryClient.ensureQueryData(adminAuditQuery(100, 0)),
    ])
  },
  head: () => ({ meta: [{ title: 'Demandes d’accès · Genomica' }] }),
  component: RequestsPage,
})

function RequestsPage() {
  const { user } = Route.useSearch()
  return <AccessRequests initialId={user ?? null} />
}
