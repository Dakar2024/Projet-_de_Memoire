import { createFileRoute, notFound, Outlet, redirect, useLocation, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { BarChart3, LayoutDashboard, LogOut, ScrollText, Settings2, ShieldCheck, Users, Activity, Menu, X } from 'lucide-react'
import { Trans, useLingui } from '@lingui/react/macro'
import { sessionQuery, useSignOut } from '@/features/auth/hooks'
import { Logo } from '@/shared/components/brand/Logo'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/$lang/admin')({
  beforeLoad: async ({ context, params, location }) => {
    const user = await context.queryClient.ensureQueryData(sessionQuery)
    if (!user) throw redirect({ to: '/$lang/sign-in', params, search: { redirect: location.href } })
    if (user.status !== 'active') throw redirect({ to: '/$lang/onboarding', params })
    if (user.role !== 'admin') throw notFound()
    return { adminUser: user }
  },
  component: AdminLayout,
})

const navigation = [
  { to: '/admin/dashboard', icon: LayoutDashboard, label: <Trans>Tableau de bord</Trans> },
  { to: '/admin/users', icon: Users, label: <Trans>Utilisateurs</Trans> },
  { to: '/admin/requests', icon: ShieldCheck, label: <Trans>Validations</Trans> },
  { to: '/admin/activity', icon: Activity, label: <Trans>Activité</Trans> },
  { to: '/admin/analytics', icon: BarChart3, label: <Trans>Analytique</Trans> },
  { to: '/admin/audit', icon: ScrollText, label: <Trans>Journal d’activité</Trans> },
  { to: '/admin/settings', icon: Settings2, label: <Trans>Paramètres</Trans> },
] as const

function AdminLayout() {
  const { adminUser } = Route.useRouteContext()
  const { lang } = Route.useParams()
  const { t } = useLingui()
  const pathname = useLocation({ select: (location) => location.pathname })
  const navigate = useNavigate()
  const signOut = useSignOut()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur sm:px-6">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={menuOpen ? t`Fermer le menu` : t`Ouvrir le menu`}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </Button>
          <LocalizedLink to="/admin/dashboard" aria-label={t`Accueil administrateur Genomica`}>
            <Logo size={26} />
          </LocalizedLink>
          <span className="hidden rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-primary sm:inline-flex">
            GENOMICA · ADMIN
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground sm:inline">{adminUser.fullName || adminUser.email}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={signOut.isPending}
            onClick={() =>
              signOut.mutate(undefined, {
                onSuccess: () => navigate({ to: '/$lang/sign-in', params: { lang } }),
              })
            }
          >
            <LogOut aria-hidden="true" />
            <span className="hidden sm:inline"><Trans>Déconnexion</Trans></span>
          </Button>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-[1600px]">
        <aside
          className={cn(
            'fixed inset-x-0 top-16 z-20 border-b border-border bg-card p-3 md:sticky md:top-16 md:h-[calc(100dvh-4rem)] md:w-64 md:shrink-0 md:border-b-0 md:border-r md:p-4',
            menuOpen ? 'block' : 'hidden md:block',
          )}
        >
          <nav aria-label={t`Navigation administrateur`} className="flex flex-col gap-1">
            {navigation.map(({ to, icon: Icon, label }) => {
              const active = pathname === `/${lang}${to}` || pathname.startsWith(`/${lang}${to}/`)
              return (
                <LocalizedLink
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                    active
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </LocalizedLink>
              )
            })}
          </nav>
          <div className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-faint">
            <Trans>Espace réservé aux administrateurs actifs.</Trans>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
