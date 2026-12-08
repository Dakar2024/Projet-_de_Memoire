import { Outlet, createFileRoute } from '@tanstack/react-router'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/$lang/_app/_workspace/analytics')({
  component: AnalyticsArea,
})

/** Analytics in the main area of the workspace: its own scroll, the sidebar stays still. */
function AnalyticsArea() {
  const { user } = Route.useRouteContext()
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      {/* Under the sidebar shell the floating menu buttons sit on top: the content starts below them. */}
      <div className={cn('mx-auto w-full max-w-6xl px-4 pb-10 sm:px-6', user.role === 'admin' ? 'pt-6 sm:pt-8' : 'pt-16')}>
        <Outlet />
      </div>
    </main>
  )
}
