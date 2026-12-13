import { Outlet, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { AdminAnalyticsShell } from '@/features/analytics/components/AdminAnalyticsShell'
import { WorkspaceShell } from '@/features/assistant/components/WorkspaceShell'
import { conversationsQuery, pinnedConversationsQuery } from '@/features/assistant/hooks'
import { sessionQuery } from '@/features/auth/hooks'

/**
 * One layout for Assistant and Analytique: the sidebar is mounted once and only the main area changes,
 * so switching tab keeps its state (collapsed, scroll). URLs stay /assistant and /analytics.
 */
export const Route = createFileRoute('/$lang/_app/_workspace')({
  // Admins have no conversations (the API refuses them): only users preload the history.
  loader: ({ context }) =>
    context.user.role === 'admin'
      ? undefined
      : Promise.all([
          context.queryClient.ensureQueryData(conversationsQuery),
          context.queryClient.ensureQueryData(pinnedConversationsQuery),
        ]),
  component: Workspace,
})

function Workspace() {
  const { user: initialUser } = Route.useRouteContext()
  const { data: sessionUser } = useQuery(sessionQuery)
  const user = sessionUser ?? initialUser
  return user.role === 'admin' ? (
    <AdminAnalyticsShell user={user}>
      <Outlet />
    </AdminAnalyticsShell>
  ) : (
    <WorkspaceShell user={user}>
      <Outlet />
    </WorkspaceShell>
  )
}
