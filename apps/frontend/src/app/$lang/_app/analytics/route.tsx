import { Link, Outlet, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { BarChart3, ChevronDown, LogOut, MessageSquare, Monitor, Moon, ShieldCheck, SlidersHorizontal, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { sessionQuery, useSignOut } from '@/features/auth/hooks'
import { ProfileAvatar, useUserAvatar } from '@/features/assistant/components/ProfileSettings'
import { Logo } from '@/shared/components/brand/Logo'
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

export const Route = createFileRoute('/$lang/_app/analytics')({
  component: AnalyticsLayout,
})

function AnalyticsLayout() {
  const { t } = useLingui()
  const { user: initialUser } = Route.useRouteContext()
  const { data: sessionUser } = useQuery(sessionQuery)
  const user = sessionUser ?? initialUser
  const { lang } = Route.useParams()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const { theme, setTheme } = useTheme()
  const { avatar } = useUserAvatar(user.id)
  const displayName = user.fullName || user.email
  const initials = getInitials(displayName)

  return (
    <div className="ambient-bg min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-card/85 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-4 sm:gap-6">
            <Link
              to={user.role === 'admin' ? '/$lang/admin/dashboard' : '/$lang/assistant'}
              params={{ lang }}
              aria-label={t`Accueil Genomica`}
              className="inline-flex items-center"
            >
              <Logo size={24} />
            </Link>
            <nav aria-label={t`Navigation principale`} className="flex items-center gap-1 rounded-xl bg-muted/60 p-1">
              {user.role === 'admin' ? (
                <Link
                  to="/$lang/admin/dashboard"
                  params={{ lang }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:text-sm"
                >
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  <Trans>Administration</Trans>
                </Link>
              ) : (
                <Link
                  to="/$lang/assistant"
                  params={{ lang }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:text-sm"
                >
                  <MessageSquare className="size-3.5" aria-hidden="true" />
                  <Trans>Assistant</Trans>
                </Link>
              )}
              <Link
                to="/$lang/analytics"
                params={{ lang }}
                aria-current="page"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-background px-2.5 text-xs font-semibold text-foreground shadow-xs sm:text-sm"
              >
                <BarChart3 className="size-3.5 text-primary" aria-hidden="true" />
                <Trans>Analytique</Trans>
              </Link>
            </nav>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger
              className="group inline-flex min-h-10 items-center gap-2 rounded-full border border-border/80 bg-background/70 py-1 pl-1 pr-2.5 text-left transition-colors hover:border-primary/25 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              aria-label={t`Menu utilisateur : ${displayName}`}
            >
              <ProfileAvatar avatar={avatar} fallback={initials} className="size-8 text-[11px]" />
              <span className="hidden max-w-36 truncate text-sm font-medium sm:block">{displayName}</span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-60 rounded-xl p-1.5">
              <DropdownMenuLabel className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
                <span className="truncate font-semibold text-foreground">{displayName}</span>
                <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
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
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  )
}

function getInitials(name: string): string {
  const parts = name.trim().split(/[\s.@]+/).filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}
