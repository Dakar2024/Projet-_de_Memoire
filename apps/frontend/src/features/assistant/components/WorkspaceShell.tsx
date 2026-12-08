import { useLingui } from '@lingui/react/macro'
import { useLocation } from '@tanstack/react-router'
import { Menu, PanelLeftOpen } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { User } from '@/shared/api/contracts'
import { Logo } from '@/shared/components/brand/Logo'
import { AppSidebar } from './AppSidebar'

/**
 * Signed-in workspace: the sidebar (Assistant / Analytique tabs, conversations, account) stays in place and
 * only the main area changes. Shared by both sections so switching tab keeps the sidebar state.
 */
export function WorkspaceShell({ user, children }: { user: User; children: ReactNode }) {
  const { t } = useLingui()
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
        {children}
      </div>
    </div>
  )
}
