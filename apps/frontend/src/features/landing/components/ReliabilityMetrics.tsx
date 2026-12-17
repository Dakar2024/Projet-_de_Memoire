import { Trans, useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'
import { SectionHeading } from './SectionHeading'

type Metric = { value: string; title: ReactNode; body: ReactNode; source: string }

/**
 * Measured reliability, December 2026 campaigns: E3b (reference/rapport_e3b.md) and E3a (reference/resultats_e3a.md).
 * Update the figures with those reports, never by hand alone.
 */
export function ReliabilityMetrics() {
  const { t, i18n } = useLingui()
  const metrics: Metric[] = [
    {
      value: '400/400',
      title: <Trans>Variants conformes à ClinVar</Trans>,
      body: <Trans>Tirage aléatoire de variants, comparés un à un à l'API officielle de ClinVar.</Trans>,
      source: t`E3b · Wilson 95 % ≥ 99 %`,
    },
    {
      value: i18n.number(0.92, { minimumFractionDigits: 2 }),
      title: <Trans>Fidélité aux sources</Trans>,
      body: <Trans>Part des affirmations appuyées par les fiches citées, relue par un humain.</Trans>,
      source: t`E3a · 14 réponses annotées`,
    },
    {
      value: i18n.number(0.029, { style: 'percent', minimumFractionDigits: 1 }),
      title: <Trans>Abstentions à tort</Trans>,
      body: <Trans>Questions documentées auxquelles l'assistant a refusé de répondre.</Trans>,
      source: t`E3a · 2 sur 70`,
    },
    {
      value: t`17 s`,
      title: <Trans>Temps de réponse médian</Trans>,
      body: <Trans>Génération d'une réponse sourcée, vérifications comprises.</Trans>,
      source: t`E3a · médiane 16,8 s`,
    },
  ]

  return (
    <section id="mesures" className="mx-auto flex max-w-[1240px] scroll-mt-28 flex-col gap-10 px-6 pt-0 pb-12">
      <SectionHeading
        eyebrow={<Trans>Fiabilité mesurée</Trans>}
        title={<Trans>Des résultats vérifiés, pas des promesses.</Trans>}
        lead={
          <Trans>
            Chaque chiffre vient d'un protocole écrit avant la mesure : données contrôlées contre ClinVar, réponses relues
            par un humain.
          </Trans>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <article key={metric.source} className="flex flex-col gap-2.5 rounded-[18px] border border-border bg-card p-7">
            <span className="text-[40px] font-semibold tabular-nums tracking-[-0.03em] text-primary">{metric.value}</span>
            <h3 className="text-base font-semibold">{metric.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{metric.body}</p>
            <span className="mt-auto border-t border-border pt-2 font-mono text-xs text-faint">{metric.source}</span>
          </article>
        ))}
      </div>
      <p className="text-[13px] text-faint">
        <Trans>
          Mesures de décembre 2026. La fidélité repose sur 14 réponses relues : intervalle de confiance large (0,83 à
          1,00), détaillé dans la méthodologie.
        </Trans>
      </p>
    </section>
  )
}
