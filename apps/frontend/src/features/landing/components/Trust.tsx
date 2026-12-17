import { Trans, useLingui } from '@lingui/react/macro'
import { Lock, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Logo } from '@/shared/components/brand/Logo'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { buttonVariants } from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'

const POINTS = [
  {
    icon: ShieldCheck,
    title: <Trans>Aucune donnée patient</Trans>,
    body: (
      <Trans>
        L'outil interroge des bases publiques. Ne saisissez jamais d'information permettant d'identifier une personne.
      </Trans>
    ),
  },
  {
    icon: Lock,
    title: <Trans>Questions non journalisées</Trans>,
    body: <Trans>Les journaux techniques ne contiennent ni la question, ni la réponse, ni aucune clé.</Trans>,
  },
  {
    icon: TriangleAlert,
    title: <Trans>Aide, pas diagnostic</Trans>,
    body: (
      <Trans>Genomica restitue les classifications déposées ; l'interprétation clinique reste l'acte du biologiste.</Trans>
    ),
  },
]

export function Trust() {
  return (
    <section id="fiabilite" aria-label="Fiabilité" className="mx-auto max-w-[1240px] scroll-mt-20 px-6 pb-24">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-8 rounded-[18px] border border-border bg-[color-mix(in_oklab,var(--primary)_6%,var(--card))] p-10">
        {POINTS.map(({ icon: Icon, title, body }, i) => (
          <div key={i} className="flex gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
              <Icon className="size-[22px]" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1.5">
              <h3 className="text-[17px] font-semibold">{title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function FinalCta() {
  return (
    <section className="mx-auto max-w-[1240px] px-6 pb-24">
      <div className="flex flex-col items-center gap-5 rounded-3xl bg-foreground px-10 py-16 text-center text-background">
        <h2 className="max-w-[720px] text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.1] tracking-[-0.03em]">
          <Trans>Interrogez ClinVar en langage naturel, avec les sources.</Trans>
        </h2>
        <p className="max-w-[560px] text-base leading-relaxed opacity-75">
          <Trans>L'accès est réservé aux professionnels. Chaque demande est examinée par un administrateur.</Trans>
        </p>
        <LocalizedLink to="/sign-up" className={cn(buttonVariants({ size: 'lg' }), 'h-[50px] px-7 text-[15px]')}>
          <Trans>Demander un accès</Trans>
        </LocalizedLink>
      </div>
    </section>
  )
}

type FooterLink = { label: React.ReactNode; to: '/' | '/privacy' | '/terms'; hash?: string }

function FooterColumn({ title, links }: { title: React.ReactNode; links: FooterLink[] }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[13px] font-semibold text-foreground">{title}</h2>
      <ul className="flex flex-col gap-2.5">
        {links.map((link, index) => (
          <li key={index}>
            <LocalizedLink to={link.to} hash={link.hash} className="transition-colors hover:text-foreground">
              {link.label}
            </LocalizedLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SiteFooter() {
  const { t } = useLingui()
  return (
    <footer className="border-t border-border bg-muted/30 text-[13px] text-muted-foreground">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-6 py-12 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="flex max-w-xs flex-col gap-3">
          <LocalizedLink to="/" className="w-fit text-foreground" aria-label={t`Genomica, accueil`}>
            <Logo size={30} />
          </LocalizedLink>
          <p className="leading-relaxed">
            <Trans>Aide à la consultation de ClinVar, MedGen, HPO et NCBI Gene.</Trans>
          </p>
        </div>
        <nav aria-label={t`Produit`}>
          <FooterColumn
            title={<Trans>Produit</Trans>}
            links={[
              { label: <Trans>Fonctionnalités</Trans>, to: '/', hash: 'fonctionnalites' },
              { label: <Trans>Aperçu</Trans>, to: '/', hash: 'apercu' },
              { label: <Trans>Données</Trans>, to: '/', hash: 'donnees' },
            ]}
          />
        </nav>
        <nav aria-label={t`Ressources`}>
          <FooterColumn
            title={<Trans>Ressources</Trans>}
            links={[
              { label: <Trans>Méthode</Trans>, to: '/', hash: 'methode' },
              { label: <Trans>Sources de données</Trans>, to: '/', hash: 'methode' },
              { label: <Trans>Fiabilité</Trans>, to: '/', hash: 'fiabilite' },
            ]}
          />
        </nav>
        <nav aria-label={t`Informations légales`}>
          <FooterColumn
            title={<Trans>Légal</Trans>}
            links={[
              { label: <Trans>Confidentialité</Trans>, to: '/privacy' },
              { label: <Trans>Conditions d'utilisation</Trans>, to: '/terms' },
            ]}
          />
        </nav>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-2 px-6 py-5 text-xs">
          <span>
            ©{' '}
            <a
              href="https://yokkutelabs.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground/80 transition-colors hover:text-foreground"
            >
              Yokkute Labs
            </a>{' '}
            · Genomica
          </span>
          <span>
            <Trans>Ne remplace pas l'interprétation clinique d'un biologiste.</Trans>
          </span>
        </div>
      </div>
    </footer>
  )
}
