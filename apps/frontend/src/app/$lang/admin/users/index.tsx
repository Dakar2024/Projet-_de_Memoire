import { createFileRoute } from '@tanstack/react-router'
import * as z from 'zod'
import { adminUsersQuery } from '@/features/admin/hooks'
import { AdminUsers } from '@/features/admin/components/AdminUsers'

/** `status` opens the list already filtered (e.g. online or suspended); `user` opens that account's window. */
const searchSchema = z.object({
  status: z.enum(['active', 'inactive', 'online', 'offline', 'pending', 'rejected', 'suspended']).optional().catch(undefined),
  user: z.uuid().optional().catch(undefined),
})

export const Route = createFileRoute('/$lang/admin/users/')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ status: search.status }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(adminUsersQuery({ query: '', status: deps.status, limit: 25, offset: 0 })),
  head: () => ({ meta: [{ title: 'Utilisateurs · Genomica' }] }),
  component: AdminUsers,
})
