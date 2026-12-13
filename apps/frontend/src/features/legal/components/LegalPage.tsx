import type { ReactNode } from 'react'
import { Trans } from '@lingui/react/macro'
import { SiteHeader } from '@/features/landing/components/SiteHeader'
import { SiteFooter } from '@/features/landing/components/Trust'

/** Shared frame of the legal pages: site header and footer, a readable column, the date of the text. */
export function LegalPage({ title, updated, children }: { title: ReactNode; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto flex max-w-[760px] flex-col gap-10 px-6 py-16">
        <header className="flex flex-col gap-3">
          <h1 className="text-[clamp(32px,4vw,44px)] font-semibold leading-[1.1] tracking-[-0.03em]">{title}</h1>
          <p className="text-sm text-muted-foreground">
            <Trans>Dernière mise à jour : {updated}</Trans>
          </p>
        </header>
        <div className="flex flex-col gap-9 text-[15px] leading-relaxed text-muted-foreground [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_section]:flex [&_section]:flex-col [&_section]:gap-3 [&_strong]:text-foreground">
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

