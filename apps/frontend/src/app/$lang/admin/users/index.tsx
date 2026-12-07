import { createFileRoute } from '@tanstack/react-router'
import * as z from 'zod'
import { adminUsersQuery } from '@/features/admin/hooks'
import { AdminUsers } from '@/features/admin/components/AdminUsers'

/** `status` lets the dashboard open the list already filtered (e.g. the suspended accounts). */
const searchSchema = z.object({
  status: z.enum(['active', 'inactive', 'pending', 'rejected', 'suspended']).optional().catch(undefined),
})

export const Route = createFileRoute('/$lang/admin/users/')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ status: search.status }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(adminUsersQuery({ query: '', status: deps.status, limit: 25, offset: 0 })),
  head: () => ({ meta: [{ title: 'Utilisateurs · Genomica' }] }),
  component: AdminUsers,
})
