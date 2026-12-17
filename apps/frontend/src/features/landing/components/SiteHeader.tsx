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
    // Floating pill: the fade under it keeps the content from showing through as it scrolls by.
    <header className="sticky top-0 z-30 bg-linear-to-b from-background from-70% to-transparent px-3 pt-3 pb-2 sm:px-6 sm:pt-6 sm:pb-4">
      <nav aria-label={t`Navigation principale`} className="mx-auto max-w-[1200px]">
        <div className="flex min-h-14 w-full items-center gap-2 rounded-full border border-border bg-card/90 py-1.5 pr-2 pl-3.5 shadow-elevated backdrop-blur-md sm:min-h-[60px] sm:pl-5">
          <LocalizedLink to="/" className="mr-auto shrink-0 text-foreground xl:mr-0" aria-label={t`Genomica, accueil`}>
            <Logo size={34} />
          </LocalizedLink>
          <div className="hidden flex-1 items-center justify-center gap-1.5 xl:flex">
            {NAV.map((item) => (
              <LocalizedLink
                key={item.key}
                to="/"
                hash={item.hash}
                className="rounded-full px-3.5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {labels[item.key]}
              </LocalizedLink>
            ))}
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <div className="hidden sm:block">
              <LanguageSwitcher />
            </div>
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
              className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground xl:hidden"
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
          <div
            id="site-mobile-navigation"
            className="mt-2 grid gap-1 rounded-3xl border border-border bg-card p-2.5 shadow-elevated xl:hidden"
          >
            {NAV.map((item) => (
              <LocalizedLink
                key={item.key}
                to="/"
                hash={item.hash}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {labels[item.key]}
              </LocalizedLink>
            ))}
            {/* Below 640 px the pill has no room for the language and sign-in: they move here. */}
            <div className="mt-1 flex items-center justify-between gap-2 border-t border-border pt-2 sm:hidden">
              <LanguageSwitcher />
              <LocalizedLink
                to="/sign-in"
                onClick={() => setMobileOpen(false)}
                className={cn(buttonVariants({ variant: 'ghost' }), 'min-h-11 rounded-full font-semibold')}
              >
                <Trans>Se connecter</Trans>
              </LocalizedLink>
            </div>
            <LocalizedLink
              to="/sign-up"
              onClick={() => setMobileOpen(false)}
              className={cn(buttonVariants({ size: 'lg' }), 'mt-1 h-[46px] rounded-full font-semibold')}
            >
              <Trans>Demander un accès</Trans>
            </LocalizedLink>
          </div>
        )}
      </nav>
    </header>
  )
}
