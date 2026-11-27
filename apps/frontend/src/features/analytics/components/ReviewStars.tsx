import { Trans, useLingui } from '@lingui/react/macro'
import { Star } from 'lucide-react'
import type { AnalyticsReviewStatusResponse, ReviewStarItem } from '@/features/analytics/schemas'
import { cn } from '@/lib/utils'
import { AnalyticsBlockCard, BlockEmpty, BlockError, BlockSkeleton, formatPercent } from './AnalyticsBlockState'

type ReviewStarsProps = {
  items?: ReviewStarItem[]
  isPending?: boolean
  isError?: boolean
  onRetry?: () => void
  title?: React.ReactNode
}

export function ReviewStars({ items, isPending = false, isError = false, onRetry, title }: ReviewStarsProps) {
  const { t, i18n } = useLingui()
  const sorted = items ? [...items].sort((a, b) => b.stars - a.stars) : []
  const total = sorted.reduce((sum, item) => sum + item.count, 0)
  const expertCount = sorted
    .filter((item) => item.stars >= 3)
    .reduce((sum, item) => sum + item.count, 0)
  const noCriteriaCount = sorted.find((item) => item.stars === 0)?.count ?? 0

  return (
    <AnalyticsBlockCard
      title={title ?? <Trans>Niveaux de revue ClinVar</Trans>}
      description={<Trans>Nombre d’étoiles de revue (0 à 4) reflétant le consensus des laboratoires et comités d’experts.</Trans>}
    >
      {isPending ? (
        <BlockSkeleton heightClass="h-56" rows={5} />
      ) : isError ? (
        <BlockError onRetry={onRetry ?? (() => {})} />
      ) : sorted.length === 0 || total === 0 ? (
        <BlockEmpty message={<Trans>Aucun niveau de revue disponible.</Trans>} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5">
              <p className="text-xs text-muted-foreground">
                <Trans>Revus par experts (3–4 étoiles)</Trans>
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {formatPercent(expertCount, total, i18n.locale)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {i18n.number(expertCount)} <Trans>variants</Trans>
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5">
              <p className="text-xs text-muted-foreground">
                <Trans>Sans critères (0 étoile)</Trans>
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {formatPercent(noCriteriaCount, total, i18n.locale)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {i18n.number(noCriteriaCount)} <Trans>variants</Trans>
              </p>
            </div>
          </div>

          <ul className="flex flex-col gap-2.5" aria-label={t`Répartition par nombre d'étoiles ClinVar`}>
            {sorted.map((item) => {
              const widthPct = total > 0 ? (item.count / total) * 100 : 0
              const pctLabel = formatPercent(item.count, total, i18n.locale)
              return (
                <li key={item.stars} className="grid grid-cols-[96px_1fr_auto] items-center gap-3 text-xs">
                  <div className="flex items-center gap-0.5" aria-label={t`${item.stars} étoiles`}>
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <Star
                        key={idx}
                        className={cn(
                          'size-3.5',
                          idx < item.stars
                            ? 'fill-[var(--sig-conf)] text-[var(--sig-conf)]'
                            : 'text-muted-foreground/30',
                        )}
                        aria-hidden="true"
                      />
                    ))}
                    <span className="ml-1.5 font-medium text-muted-foreground tabular-nums">{item.stars}</span>
                  </div>
                  <div
                    role="img"
                    aria-label={t`${item.stars} étoiles : ${i18n.number(item.count)} variants (${pctLabel})`}
                    className="h-3.5 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${Math.max(item.count > 0 ? 2 : 0, widthPct)}%` }}
                    />
                  </div>
                  <span className="min-w-[92px] text-right font-medium tabular-nums text-foreground">
                    {i18n.number(item.count)} <span className="text-muted-foreground">({pctLabel})</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </AnalyticsBlockCard>
  )
}

export type { AnalyticsReviewStatusResponse }
