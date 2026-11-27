import { Trans, useLingui } from '@lingui/react/macro'
import { Calendar, Dna, FileSpreadsheet, HeartPulse, Info } from 'lucide-react'
import { SIGNIFICANCE_META } from '@/features/assistant/significance'
import type { AnalyticsOverview } from '@/features/analytics/schemas'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { BlockEmpty, BlockError, formatPercent } from './AnalyticsBlockState'

type KpiCardsProps = {
  data?: AnalyticsOverview
  isPending: boolean
  isError: boolean
  onRetry: () => void
}

export function KpiCards({ data, isPending, isError, onRetry }: KpiCardsProps) {
  const { t, i18n } = useLingui()

  if (isPending) {
    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label={t`Chargement des indicateurs`}>
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="flex min-h-28 flex-col justify-between rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3 w-24" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (isError) {
    return <BlockError onRetry={onRetry} />
  }

  if (!data || data.total_variants === 0) {
    return <BlockEmpty message={<Trans>Aucun variant disponible pour cette sélection.</Trans>} />
  }

  const { by_class: c, total_variants: total } = data
  const benignTotal = c.B + c.LB
  const pathogenicTotal = c.P + c.LP

  const cards: Array<{
    key: string
    label: React.ReactNode
    value: string
    detail: React.ReactNode
    dotColor?: string
    icon?: React.ReactNode
  }> = [
    {
      key: 'total',
      label: <Trans>Total variants</Trans>,
      value: i18n.number(total),
      detail: (
        <Trans>
          {i18n.number(data.gene_count)} gènes · {i18n.number(data.disease_count)} maladies
        </Trans>
      ),
      icon: <FileSpreadsheet className="size-4" aria-hidden="true" />,
    },
    {
      key: 'pathogenic',
      label: <Trans>Pathogènes (P)</Trans>,
      value: i18n.number(c.P),
      detail: formatPercent(c.P, total, i18n.locale),
      dotColor: SIGNIFICANCE_META.P.colorVar,
    },
    {
      key: 'likely-pathogenic',
      label: <Trans>Prob. pathogènes (LP)</Trans>,
      value: i18n.number(c.LP),
      detail: formatPercent(c.LP, total, i18n.locale),
      dotColor: SIGNIFICANCE_META.LP.colorVar,
    },
    {
      key: 'p-lp-share',
      label: <Trans>Part P + LP</Trans>,
      value: formatPercent(pathogenicTotal, total, i18n.locale),
      detail: <Trans>{i18n.number(pathogenicTotal)} variants</Trans>,
      icon: <HeartPulse className="size-4" aria-hidden="true" />,
    },
    {
      key: 'vus',
      label: <Trans>VUS (incertains)</Trans>,
      value: i18n.number(c.VUS),
      detail: formatPercent(c.VUS, total, i18n.locale),
      dotColor: SIGNIFICANCE_META.VUS.colorVar,
    },
    {
      key: 'benign',
      label: <Trans>Bénins (B + LB)</Trans>,
      value: i18n.number(benignTotal),
      detail: formatPercent(benignTotal, total, i18n.locale),
      dotColor: SIGNIFICANCE_META.B.colorVar,
    },
    {
      key: 'conflicting',
      label: <Trans>Conflictuels</Trans>,
      value: i18n.number(c.conflicting),
      detail: formatPercent(c.conflicting, total, i18n.locale),
      dotColor: SIGNIFICANCE_META.conflicting.colorVar,
    },
    {
      key: 'scope',
      label: <Trans>Archive ClinVar</Trans>,
      value: data.archive,
      detail: (
        <Trans>
          {i18n.number(data.gene_count)} gènes · {i18n.number(data.disease_count)} maladies
        </Trans>
      ),
      icon: <Calendar className="size-4" aria-hidden="true" />,
    },
  ]

  return (
    <div className="flex flex-col gap-3">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t`Indicateurs clés ClinVar`}>
        {cards.map((card) => (
          <div
            key={card.key}
            className="flex min-h-28 flex-col justify-between rounded-2xl border border-border/80 bg-card p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                {card.dotColor && (
                  <span
                    className="size-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: card.dotColor }}
                    aria-hidden="true"
                  />
                )}
                {card.label}
              </span>
              {card.icon && (
                <span className="text-muted-foreground/80">{card.icon}</span>
              )}
            </div>
            <div className="mt-3">
              <p className="text-2xl font-semibold tabular-nums tracking-tight text-foreground sm:text-[1.75rem]">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{card.detail}</p>
            </div>
          </div>
        ))}
      </section>
      <p className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          <Trans>
            Données issues de ClinVar (archive du mois indiqué). Ces chiffres décrivent des variants publiés, pas des
            patients, et ne constituent pas un diagnostic.
          </Trans>
        </span>
      </p>
    </div>
  )
}

export function PanelBadge({ panel }: { panel: 'breast_cancer' | 'sickle_cell' }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
      <Dna className="size-3 text-primary" aria-hidden="true" />
      {panel === 'breast_cancer' ? <Trans>Cancer du sein</Trans> : <Trans>Drépanocytose</Trans>}
    </span>
  )
}
