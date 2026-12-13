import { Trans, useLingui } from '@lingui/react/macro'
import { Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Logo } from '@/shared/components/brand/Logo'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import LanguageSwitcher from '@/shared/components/LanguageSwitcher'
import { ThemeToggle } from '@/shared/components/ThemeToggle'
import { buttonVariants } from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'

// Sections of the home page, linked by route + hash so they also work from the legal pages.
const NAV = [
  { hash: 'fonctionnalites', key: 'features' },
  { hash: 'donnees', key: 'data' },
  { hash: 'methode', key: 'method' },
  { hash: 'fiabilite', key: 'trust' },
] as const

export function SiteHeader() {
  const { t } = useLingui()
  const [mobileOpen, setMobileOpen] = useState(false)
  const labels = {
    features: t`Fonctionnalités`,
    data: t`Données`,
    method: t`Méthode`,
    trust: t`Fiabilité`,
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
      <nav
        aria-label={t`Navigation principale`}
        className="mx-auto flex max-w-[1200px] flex-col px-4 sm:px-6"
      >
        <div className="flex min-h-16 w-full items-center gap-2">
          <LocalizedLink to="/" className="shrink-0 text-foreground" aria-label={t`Genomica, accueil`}>
            <Logo size={34} />
          </LocalizedLink>
          <div className="ml-6 hidden items-center gap-1.5 xl:flex">
            {NAV.map((item) => (
              <LocalizedLink
                key={item.key}
                to="/"
                hash={item.hash}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {labels[item.key]}
              </LocalizedLink>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
            <LocalizedLink
              to="/sign-in"
              className={cn(buttonVariants({ variant: 'ghost', size: 'lg' }), 'hidden h-10 rounded-full px-4 font-semibold sm:inline-flex')}
            >
              <Trans>Se connecter</Trans>
            </LocalizedLink>
            <LocalizedLink
              to="/sign-up"
              className={cn(buttonVariants({ size: 'lg' }), 'hidden h-10 rounded-full px-5 font-semibold xl:inline-flex')}
            >
              <Trans>Demander un accès</Trans>
            </LocalizedLink>
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground xl:hidden"
              aria-label={mobileOpen ? t`Fermer le menu` : t`Ouvrir le menu`}
              aria-expanded={mobileOpen}
              aria-controls="site-mobile-navigation"
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
        {mobileOpen && (
          <div id="site-mobile-navigation" className="grid gap-1 border-t border-border py-3 xl:hidden">
            {NAV.map((item) => (
              <LocalizedLink
                key={item.key}
                to="/"
                hash={item.hash}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {labels[item.key]}
              </LocalizedLink>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border pt-3">
              <LocalizedLink
                to="/sign-in"
                onClick={() => setMobileOpen(false)}
                className={cn(buttonVariants({ variant: 'outline' }), 'min-h-10')}
              >
                <Trans>Se connecter</Trans>
              </LocalizedLink>
              <LocalizedLink
                to="/sign-up"
                onClick={() => setMobileOpen(false)}
                className={cn(buttonVariants(), 'min-h-10')}
              >
                <Trans>Demander un accès</Trans>
              </LocalizedLink>
            </div>
          </div>
        )}
      </nav>
    </header>
  )
}
