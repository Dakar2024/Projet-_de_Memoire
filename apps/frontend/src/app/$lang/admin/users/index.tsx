import { createFileRoute } from '@tanstack/react-router'
import * as z from 'zod'
import { adminUsersQuery } from '@/features/admin/hooks'
import { AdminUsers } from '@/features/admin/components/AdminUsers'

/** `status` and `mailbox` let other pages open the list already filtered (e.g. suspended or personal accounts). */
const searchSchema = z.object({
  status: z.enum(['active', 'inactive', 'pending', 'rejected', 'suspended']).optional().catch(undefined),
  mailbox: z.enum(['personal', 'institutional']).optional().catch(undefined),
})

export const Route = createFileRoute('/$lang/admin/users/')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ status: search.status, mailbox: search.mailbox }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(
      adminUsersQuery({ query: '', status: deps.status, mailbox: deps.mailbox, limit: 25, offset: 0 }),
    ),
  head: () => ({ meta: [{ title: 'Utilisateurs · Genomica' }] }),
  component: AdminUsers,
})
