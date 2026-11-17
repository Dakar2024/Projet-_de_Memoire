import { createFileRoute } from '@tanstack/react-router'
import { adminUsersQuery } from '@/features/admin/hooks'
import { AdminUsers } from '@/features/admin/components/AdminUsers'

export const Route = createFileRoute('/$lang/admin/users')({
  loader: ({ context }) => context.queryClient.ensureQueryData(
    adminUsersQuery({ query: '', limit: 25, offset: 0 }),
  ),
  head: () => ({ meta: [{ title: 'Utilisateurs · Genomica' }] }),
  component: AdminUsers,
})
