import { createFileRoute, notFound, Outlet, redirect, useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Activity, ChevronDown, ChevronRight, LayoutDashboard, LogOut, Menu, Gauge, Monitor, Moon, PanelLeftClose, PanelLeftOpen, ScrollText, ShieldCheck, SlidersHorizontal, Sun, Users, X } from 'lucide-react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useTheme } from 'next-themes'
import { sessionQuery, useSignOut } from '@/features/auth/hooks'
import { Logo } from '@/shared/components/brand/Logo'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/$lang/admin')({
  beforeLoad: async ({ context, params, location }) => {
    const user = await context.queryClient.ensureQueryData(sessionQuery)
    if (!user) throw redirect({ to: '/$lang/sign-in', params, search: { redirect: location.href } })
    if (user.role !== 'admin') throw notFound()
    return { adminUser: user }
  },
  component: AdminLayout,
})

// Governance and operations only: the ClinVar explorer is a user feature, and no page shows question text.
const navigation = [
  { to: '/admin/dashboard', icon: LayoutDashboard, label: <Trans>Tableau de bord</Trans> },
  { to: '/admin/requests', icon: ShieldCheck, label: <Trans>Validations</Trans> },
  { to: '/admin/users', icon: Users, label: <Trans>Utilisateurs</Trans> },
  { to: '/admin/activity', icon: Activity, label: <Trans>Activité</Trans> },
  { to: '/admin/analytics', icon: Gauge, label: <Trans>Usage et coûts</Trans> },
  { to: '/admin/audit', icon: ScrollText, label: <Trans>Journal d’audit</Trans> },
  { to: '/admin/settings', icon: SlidersHorizontal, label: <Trans>Réglages</Trans> },
] as const

function AdminLayout() {
  const { adminUser } = Route.useRouteContext()
  const { lang } = Route.useParams()
  const { t } = useLingui()
  const pathname = useLocation({ select: (location) => location.pathname })
  const navigate = useNavigate()
  const signOut = useSignOut()
  const { theme, setTheme } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const displayName = adminUser.fullName || adminUser.email
  const initials = getInitials(adminUser.fullName || adminUser.email)

  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top_right,var(--ambient-1),transparent_36%),var(--background)]">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-card/85 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex min-h-[72px] max-w-[1600px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label={menuOpen ? t`Fermer le menu` : t`Ouvrir le menu`}
              aria-expanded={menuOpen}
              aria-controls="admin-sidebar"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </Button>
            <LocalizedLink to="/admin/dashboard" aria-label={t`Accueil administrateur Genomica`}>
              <Logo size={26} />
            </LocalizedLink>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <DropdownMenu>
              <DropdownMenuTrigger
                className="group inline-flex min-h-11 items-center gap-2 rounded-full border border-border/80 bg-background/70 py-1 pl-1 pr-2.5 text-left transition-colors hover:border-primary/25 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:gap-2.5 sm:pr-3"
                aria-label={t`Profil administrateur : ${displayName}`}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold tracking-wide text-primary ring-1 ring-primary/15">
                  {initials}
                </span>
                <span className="hidden max-w-40 truncate text-sm font-medium sm:block">{displayName}</span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={10} className="w-64 rounded-xl p-1.5">
                <DropdownMenuLabel className="flex min-w-0 flex-col gap-1 px-3 py-2">
                  <span className="truncate font-semibold text-foreground">{displayName}</span>
                  <span className="truncate font-normal text-muted-foreground">{adminUser.email}</span>
                  <span className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary">
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    <Trans>Administrateur</Trans>
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <SlidersHorizontal aria-hidden="true" />
                    <Trans>Thème</Trans>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-44">
                    <DropdownMenuRadioGroup value={theme ?? 'system'} onValueChange={setTheme}>
                      <DropdownMenuRadioItem value="system">
                        <Monitor aria-hidden="true" />
                        <Trans>Système</Trans>
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="light">
                        <Sun aria-hidden="true" />
                        <Trans>Clair</Trans>
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="dark">
                        <Moon aria-hidden="true" />
                        <Trans>Sombre</Trans>
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={signOut.isPending}
                  onSelect={() =>
                    signOut.mutate(undefined, {
                      onSuccess: () => navigate({ to: '/$lang/sign-in', params: { lang } }),
                    })
                  }
                >
                  <LogOut aria-hidden="true" />
                  <Trans>Se déconnecter</Trans>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      {menuOpen && (
        <button
          type="button"
          className="fixed inset-x-0 bottom-0 top-[72px] z-10 bg-foreground/20 backdrop-blur-[2px] md:hidden"
          aria-label={t`Fermer le menu`}
          onClick={() => setMenuOpen(false)}
        />
      )}
      <div className="mx-auto flex w-full max-w-[1600px]">
        <aside
          id="admin-sidebar"
          className={cn(
            'fixed inset-x-0 top-[72px] z-20 max-h-[calc(100dvh-4.5rem)] overflow-y-auto overflow-x-hidden border-b border-border bg-card/95 shadow-xl backdrop-blur-xl transition-[width] duration-200 ease-out md:sticky md:top-[72px] md:h-[calc(100dvh-4.5rem)] md:shrink-0 md:border-b-0 md:border-r md:border-border/80 md:bg-card/65 md:shadow-none',
            menuOpen ? 'flex flex-col' : 'hidden md:flex md:flex-col',
            sidebarOpen ? 'md:w-[272px]' : 'md:w-[76px]',
          )}
        >
          <div className={cn('flex min-h-full w-full flex-col p-4', sidebarOpen ? 'md:p-5' : 'md:items-center md:px-3 md:py-5')}>
            <div className="flex min-h-0 w-full flex-col gap-3">
              <div className={cn('flex items-center justify-between px-2', !sidebarOpen && 'md:justify-center md:px-0')}>
                <p className={cn('text-[10px] font-semibold uppercase tracking-[0.18em] text-faint', !sidebarOpen && 'md:hidden')}>
                  <Trans>Espace de travail</Trans>
                </p>
                <button
                  type="button"
                  onClick={() => setSidebarOpen((open) => !open)}
                  className="hidden size-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-border/80 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:inline-flex"
                  aria-label={sidebarOpen ? t`Fermer la barre latérale` : t`Ouvrir la barre latérale`}
                  title={sidebarOpen ? t`Fermer la barre latérale` : t`Ouvrir la barre latérale`}
                  aria-expanded={sidebarOpen}
                  aria-controls="admin-navigation"
                >
                  {sidebarOpen ? <PanelLeftClose className="size-4" aria-hidden="true" /> : <PanelLeftOpen className="size-4" aria-hidden="true" />}
                </button>
              </div>
              <nav id="admin-navigation" aria-label={t`Navigation administrateur`} className="flex flex-col gap-1.5">
                {navigation.map(({ to, icon: Icon, label }) => {
                  const active = pathname === `/${lang}${to}` || pathname.startsWith(`/${lang}${to}/`)
                  return (
                    <LocalizedLink
                      key={to}
                      to={to}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMenuOpen(false)}
                      className={cn(
                        'group relative flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm font-medium transition-all duration-200',
                        !sidebarOpen && 'md:justify-center md:px-0',
                        active
                          ? 'border-primary/20 bg-primary/10 text-primary shadow-xs'
                          : 'border-transparent text-muted-foreground hover:border-border/80 hover:bg-background/80 hover:text-foreground',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                          active ? 'bg-primary text-primary-foreground shadow-xs' : 'bg-muted/80 text-muted-foreground group-hover:bg-muted group-hover:text-foreground',
                        )}
                      >
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                      </span>
                      <span className={cn('min-w-0 flex-1 truncate', !sidebarOpen && 'md:sr-only')}>{label}</span>
                      {active && (
                        <ChevronRight
                          className={cn('size-4 shrink-0 text-primary/70', !sidebarOpen && 'md:hidden')}
                          aria-hidden="true"
                        />
                      )}
                    </LocalizedLink>
                  )
                })}
              </nav>
            </div>
            <div
              className={cn(
                'mt-6 w-full rounded-2xl border border-border/80 bg-background/70 p-3.5 md:mt-auto',
                !sidebarOpen && 'md:flex md:justify-center md:p-2',
              )}
              title={!sidebarOpen ? t`Accès sécurisé` : undefined}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                </span>
                <div className={cn('min-w-0', !sidebarOpen && 'md:hidden')}>
                  <p className="text-xs font-semibold"><Trans>Accès sécurisé</Trans></p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    <Trans>Espace réservé aux administrateurs actifs.</Trans>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-7 sm:px-6 sm:py-9 lg:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function getInitials(name: string): string {
  const parts = name.trim().split(/[\s@.]+/).filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}
