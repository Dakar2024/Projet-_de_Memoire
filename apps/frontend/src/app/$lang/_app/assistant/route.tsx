import { Outlet, createFileRoute, useLocation } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'
import { Menu, PanelLeftOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { sessionQuery } from '@/features/auth/hooks'
import { AppSidebar } from '@/features/assistant/components/AppSidebar'
import { conversationsQuery } from '@/features/assistant/hooks'
import { Logo } from '@/shared/components/brand/Logo'

/** Assistant shell: conversation history on the left, the current thread on the right. */
export const Route = createFileRoute('/$lang/_app/assistant')({
  loader: ({ context }) => context.queryClient.ensureQueryData(conversationsQuery),
  component: AssistantLayout,
})

function AssistantLayout() {
  const { t } = useLingui()
  const { user: initialUser } = Route.useRouteContext()
  const { data: sessionUser } = useQuery(sessionQuery)
  const user = sessionUser ?? initialUser
  const { lang } = Route.useParams()
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const pathname = useLocation({ select: (location) => location.pathname })

  useEffect(() => setMenuOpen(false), [pathname])

  const controlClass =
    'inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'

  return (
    <div className="ambient-bg flex h-dvh overflow-hidden">
      <AppSidebar
        user={user}
        open={menuOpen}
        collapsed={collapsed}
        onClose={() => setMenuOpen(false)}
        onCollapse={() => setCollapsed(true)}
      />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-16 items-start justify-between bg-linear-to-b from-background via-background/70 to-transparent px-3.5 pt-2">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className={`${controlClass} lg:hidden`}
              aria-label={t`Ouvrir l'historique`}
              aria-expanded={menuOpen}
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            {collapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                className={`${controlClass} max-lg:hidden`}
                aria-label={t`Ouvrir l'historique`}
              >
                <PanelLeftOpen className="size-5" aria-hidden="true" />
              </button>
            )}
            <span className="lg:hidden">
              <Logo size={24} />
            </span>
          </div>
        </div>
        <Outlet />
      </div>
    </div>
  )
}
