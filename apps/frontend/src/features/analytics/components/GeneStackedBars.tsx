import { Link, useParams } from '@tanstack/react-router'
import { Trans, useLingui } from '@lingui/react/macro'
import { ChevronRight } from 'lucide-react'
import type { AnalyticsGenesResponse } from '@/features/analytics/schemas'
import {
  AnalyticsBlockCard,
  BlockEmpty,
  BlockError,
  BlockSkeleton,
  ClassStackedBar,
  SignificanceLegend,
  formatPercent,
} from './AnalyticsBlockState'
import { PanelBadge } from './KpiCards'

type GeneStackedBarsProps = {
  data?: AnalyticsGenesResponse
  isPending: boolean
  isError: boolean
  onRetry: () => void
}

export function GeneStackedBars({ data, isPending, isError, onRetry }: GeneStackedBarsProps) {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang' })

  const items = data ? [...data.items].sort((a, b) => b.total - a.total) : []
  const maxTotal = items.length > 0 ? Math.max(...items.map((item) => item.total)) : 0

  return (
    <AnalyticsBlockCard
      title={<Trans>Variants par gène</Trans>}
      description={
        <Trans>
          Répartition des variants par classe clinique, triés par volume décroissant. Sélectionnez un gène pour ouvrir
          sa fiche détaillée.
        </Trans>
      }
    >
      {isPending ? (
        <BlockSkeleton heightClass="h-72" rows={6} />
      ) : isError ? (
        <BlockError onRetry={onRetry} />
      ) : items.length === 0 ? (
        <BlockEmpty message={<Trans>Aucun gène trouvé pour ces filtres.</Trans>} />
      ) : (
        <div className="flex flex-col gap-4">
          <SignificanceLegend />
          <ul className="flex flex-col divide-y divide-border/70" aria-label={t`Répartition des variants par gène`}>
            {items.map((gene) => {
              const pathogenicCount = gene.by_class.P + gene.by_class.LP
              const pathogenicPct = formatPercent(pathogenicCount, gene.total, i18n.locale)
              const ariaSummary = t`${gene.symbol} : ${i18n.number(gene.total)} variants au total, dont ${pathogenicPct} pathogènes ou probablement pathogènes.`

              return (
                <li key={gene.symbol}>
                  <Link
                    to="/$lang/analytics/genes/$symbol"
                    params={{ lang, symbol: gene.symbol }}
                    className="group grid grid-cols-1 items-center gap-2 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[150px_1fr_auto] sm:gap-4"
                  >
                    <div className="flex items-center justify-between gap-2 sm:justify-start">
                      <span className="font-mono text-sm font-semibold text-foreground group-hover:text-primary">
                        {gene.symbol}
                      </span>
                      <PanelBadge panel={gene.panel} />
                    </div>
                    <ClassStackedBar
                      byClass={gene.by_class}
                      total={gene.total}
                      maxTotal={maxTotal}
                      ariaLabel={ariaSummary}
                    />
                    <div className="flex items-center justify-between gap-3 text-xs tabular-nums sm:justify-end">
                      <span className="font-semibold text-foreground">{i18n.number(gene.total)}</span>
                      <span className="min-w-[78px] text-right text-muted-foreground">
                        {pathogenicPct} <span className="sr-only"><Trans>pathogènes</Trans></span>
                        <span aria-hidden="true">P+LP</span>
                      </span>
                      <ChevronRight
                        className="size-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </AnalyticsBlockCard>
  )
}
