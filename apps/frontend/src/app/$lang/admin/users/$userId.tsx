import { createFileRoute, notFound } from '@tanstack/react-router'
import { adminUserQuery } from '@/features/admin/hooks'
import { AdminUserDetailsPage } from '@/features/admin/components/AdminUserDetails'

export const Route = createFileRoute('/$lang/admin/users/$userId')({
  loader: async ({ context, params }) => {
    const user = await context.queryClient.ensureQueryData(adminUserQuery(params.userId))
    if (!user) throw notFound()
  },
  head: () => ({ meta: [{ title: 'Compte utilisateur · Genomica' }] }),
  component: AdminUserDetailsPage,
})
