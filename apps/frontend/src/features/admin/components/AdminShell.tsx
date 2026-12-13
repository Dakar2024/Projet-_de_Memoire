import { useState, type ReactNode } from 'react'
import { useTheme } from 'next-themes'
import { Monitor, Moon, SlidersHorizontal, Sun } from 'lucide-react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import type { User } from '@/shared/api/contracts'
import { useSignOut } from '@/features/auth/hooks'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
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
import { accessRequestsQuery } from '../hooks'
import { initialsOf } from './AdminUi'
import { ICON_PATHS } from './icons'

type NavItem = {
  to: '/admin/dashboard' | '/admin/activity' | '/admin/users' | '/admin/requests' | '/admin/analytics' | '/admin/audit' | '/admin/settings'
  icon: keyof typeof ICON_PATHS
  label: ReactNode
  /** Phone tab bar: seven full names do not fit on one row. */
  short: ReactNode
}

// Governance and operations only: the ClinVar explorer is a user feature, and no page shows question text.
const NAVIGATION: Array<{ group: ReactNode; items: NavItem[] }> = [
  {
    group: <Trans>Pilotage</Trans>,
    items: [
      { to: '/admin/dashboard', icon: 'home', label: <Trans>Vue d’ensemble</Trans>, short: <Trans>Accueil</Trans> },
      { to: '/admin/activity', icon: 'activity', label: <Trans>Activité</Trans>, short: <Trans>Activité</Trans> },
    ],
  },
  {
    group: <Trans>Comptes</Trans>,
    items: [
      { to: '/admin/users', icon: 'users', label: <Trans>Utilisateurs</Trans>, short: <Trans>Utilisateurs</Trans> },
      { to: '/admin/requests', icon: 'inbox', label: <Trans>Demandes d’accès</Trans>, short: <Trans>Demandes</Trans> },
    ],
  },
  {
    group: <Trans>Système</Trans>,
    items: [
      { to: '/admin/analytics', icon: 'gauge', label: <Trans>Usage et coûts</Trans>, short: <Trans>Coûts</Trans> },
      { to: '/admin/audit', icon: 'shield', label: <Trans>Journal d’audit</Trans>, short: <Trans>Audit</Trans> },
      { to: '/admin/settings', icon: 'settings', label: <Trans>Paramètres</Trans>, short: <Trans>Réglages</Trans> },
    ],
  },
]

/**
 * Back-office frame of the validated mock-up (reference/maquette_back_office): full sidebar on desktop
 * (collapsible), icon rail on tablets, bottom tab bar on phones. The layout is driven by admin.css.
 */
export function AdminShell({ adminUser, lang, children }: { adminUser: User; lang: string; children: ReactNode }) {
  const { t } = useLingui()
  const pathname = useLocation({ select: (location) => location.pathname })
  const [collapsed, setCollapsed] = useState(false)
  const pending = useQuery(accessRequestsQuery).data?.length ?? 0
  const isActive = (to: string) => pathname === `/${lang}${to}` || pathname.startsWith(`/${lang}${to}/`)
  const toggleLabel = collapsed ? t`Déplier la barre latérale` : t`Replier la barre latérale`

  return (
    <div className="gx">
      <aside className={collapsed ? 'gx-side is-collapsed' : 'gx-side'}>
        <div className="gx-brand">
          <img className="gx-mark" src="/logo-mark.webp" alt="Genomica" width={36} height={36} style={{ borderRadius: 9 }} />
          <LocalizedLink to="/admin/dashboard" className="gx-word" aria-label={t`Accueil de l’administration`}>
            <img src="/logo-wordmark.webp" alt="Genomica" width={134} height={26} className="block dark:hidden" style={{ width: 134, height: 'auto' }} />
            <img src="/logo-wordmark-dark.webp" alt="" width={134} height={26} className="hidden dark:block" style={{ width: 134, height: 'auto' }} />
            <span><Trans>Console d’administration</Trans></span>
          </LocalizedLink>
          <button
            type="button"
            className="gx-toggle"
            onClick={() => setCollapsed((value) => !value)}
            aria-expanded={!collapsed}
            aria-controls="admin-nav"
            aria-label={toggleLabel}
            title={toggleLabel}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
              <path d={collapsed ? 'm13 10 2 2-2 2' : 'm15 10-2 2 2 2'} />
            </svg>
          </button>
        </div>
        <nav id="admin-nav" className="gx-nav" aria-label={t`Navigation administrateur`}>
          {NAVIGATION.map(({ group, items }, index) => (
            <div key={index} className="gx-group">
              <span className="gx-grp">{group}</span>
              {items.map((item) => (
                <NavLink key={item.to} item={item} active={isActive(item.to)} badge={item.to === '/admin/requests' ? pending : 0} />
              ))}
            </div>
          ))}
        </nav>
        <ProfileMenu adminUser={adminUser} lang={lang}>
          <button type="button" className="gx-prof" aria-label={t`Profil administrateur`}>
            <span className="gx-avatar-dark" aria-hidden="true">{initialsOf(adminUser.fullName || adminUser.email)}</span>
            <span className="gx-prof-txt">
              <span style={{ fontSize: 13, fontWeight: 600 }}><Trans>Administrateur</Trans></span>
              <span style={{ fontSize: 11.5, color: 'var(--gx-muted)' }}><Trans>Compte système · 2FA active</Trans></span>
            </span>
          </button>
        </ProfileMenu>
      </aside>
      <main className="gx-main">
        <div className="gx-mbar">
          <img src="/logo-mark.webp" alt="" width={30} height={30} style={{ borderRadius: 8 }} />
          <span style={{ fontSize: 16, fontWeight: 700, flex: 1 }}>Genomica</span>
          <ProfileMenu adminUser={adminUser} lang={lang}>
            <button type="button" className="gx-avatar-dark" style={{ width: 32, height: 32, border: 0, fontSize: 12 }} aria-label={t`Profil administrateur`}>
              {initialsOf(adminUser.fullName || adminUser.email)}
            </button>
          </ProfileMenu>
        </div>
        {children}
      </main>
    </div>
  )
}

function NavLink({ item, active, badge }: { item: NavItem; active: boolean; badge: number }) {
  return (
    <LocalizedLink to={item.to} className="gx-item" aria-current={active ? 'page' : undefined}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
        <path d={ICON_PATHS[item.icon]} />
      </svg>
      <span className="gx-lbl">{item.label}</span>
      <span className="gx-short" aria-hidden="true">{item.short}</span>
      {badge > 0 && (
        <>
          <span className="gx-badge">{badge}<span className="sr-only"> <Trans>en attente</Trans></span></span>
          <span className="gx-dot" aria-hidden="true" />
        </>
      )}
    </LocalizedLink>
  )
}

/** The admin's identity, theme and sign-out: the profile card on desktop, the avatar of the top bar on phones. */
function ProfileMenu({ adminUser, lang, children }: { adminUser: User; lang: string; children: ReactNode }) {
  const navigate = useNavigate()
  const signOut = useSignOut()
  // Same next-themes choice as the assistant: one theme for the whole site.
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64 rounded-xl p-1.5">
        <DropdownMenuLabel className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
          <span className="truncate font-semibold text-foreground">{adminUser.fullName || <Trans>Administrateur</Trans>}</span>
          <span className="truncate font-normal text-muted-foreground">{adminUser.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <SlidersHorizontal aria-hidden="true" />
            <Trans>Thème</Trans>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-[180px]">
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
          onSelect={() => signOut.mutate(undefined, { onSuccess: () => navigate({ to: '/$lang/admin/sign-in', params: { lang } }) })}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON_PATHS.logout} /></svg>
          <Trans>Se déconnecter</Trans>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
