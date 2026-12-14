import { createFileRoute, notFound, Outlet, redirect } from '@tanstack/react-router'
import { sessionQuery } from '@/features/auth/hooks'
import { AdminShell } from '@/features/admin/components/AdminShell'

export const Route = createFileRoute('/$lang/admin')({
  beforeLoad: async ({ context, params }) => {
    const user = await context.queryClient.ensureQueryData(sessionQuery)
    if (!user) throw redirect({ to: '/$lang/admin/sign-in', params })
    if (user.role !== 'admin') throw notFound()
    return { adminUser: user }
  },
  component: AdminLayout,
})

function AdminLayout() {
  const { adminUser } = Route.useRouteContext()
  const { lang } = Route.useParams()
  return (
    <AdminShell adminUser={adminUser} lang={lang}>
      <Outlet />
    </AdminShell>
  )
}
