import { Trans, useLingui } from '@lingui/react/macro'
import { ArrowRight, CalendarClock } from 'lucide-react'
import { SIGNIFICANCE_META } from '@/features/assistant/significance'
import type { AnalyticsReclassificationsResponse } from '@/features/analytics/schemas'
import { AnalyticsBlockCard, BlockEmpty, BlockError, BlockSkeleton } from './AnalyticsBlockState'

type ReclassificationChartProps = {
  data?: AnalyticsReclassificationsResponse
  isPending: boolean
  isError: boolean
  onRetry: () => void
}

export function ReclassificationChart({ data, isPending, isError, onRetry }: ReclassificationChartProps) {
  const { t, i18n } = useLingui()

  const isEmpty =
    !data ||
    (data.available_from_next_archive && data.by_month.length === 0 && data.latest.length === 0) ||
    (data.by_month.length === 0 && data.latest.length === 0)

  // Group monthly counts for the SVG bar/line chart when populated
  const months = data
    ? Array.from(
        data.by_month.reduce((acc, entry) => {
          acc.set(entry.month, (acc.get(entry.month) ?? 0) + entry.count)
          return acc
        }, new Map<string, number>()),
      ).map(([month, count]) => ({ month, count }))
    : []

  const maxMonthCount = months.length > 0 ? Math.max(...months.map((m) => m.count)) : 0

  return (
    <AnalyticsBlockCard
      title={<Trans>Reclassifications</Trans>}
      description={<Trans>Évolution mensuelle des changements de classification clinique entre archives ClinVar.</Trans>}
    >
      {isPending ? (
        <BlockSkeleton heightClass="h-44" rows={3} />
      ) : isError ? (
        <BlockError onRetry={onRetry} />
      ) : isEmpty ? (
        <BlockEmpty
          icon={<CalendarClock className="size-5" aria-hidden="true" />}
          message={<Trans>Disponible à partir de la prochaine archive mensuelle</Trans>}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {months.length > 0 && (
            <div className="flex flex-col gap-2">
              <div
                role="img"
                aria-label={t`Reclassifications par mois sur ${months.length} mois`}
                className="flex h-36 items-end gap-2 border-b border-border px-1 pt-4"
              >
                {months.map((m) => {
                  const heightPct = maxMonthCount > 0 ? Math.max(6, (m.count / maxMonthCount) * 100) : 0
                  return (
                    <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                        {i18n.number(m.count)}
                      </span>
                      <div
                        className="w-full max-w-12 rounded-t-md bg-primary"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                  )
                })}
              </div>
              <div className="flex gap-2 px-1">
                {months.map((m) => (
                  <span key={m.month} className="flex-1 text-center font-mono text-[11px] text-muted-foreground">
                    {m.month}
                  </span>
                ))}
              </div>
            </div>
          )}

          {data.latest.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm" aria-label={t`Dernières reclassifications`}>
                <thead className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="pb-2 pr-4 font-medium"><Trans>Gène</Trans></th>
                    <th scope="col" className="pb-2 pr-4 font-medium"><Trans>Changement</Trans></th>
                    <th scope="col" className="pb-2 text-right font-medium"><Trans>Date</Trans></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {data.latest.map((item) => {
                    const fromMeta = SIGNIFICANCE_META[item.from]
                    const toMeta = SIGNIFICANCE_META[item.to]
                    return (
                      <tr key={`${item.variant_id}-${item.changed_on}`}>
                        <td className="py-2.5 pr-4 font-mono font-semibold">{item.gene}</td>
                        <td className="py-2.5 pr-4">
                          <span className="inline-flex items-center gap-2 text-xs font-medium">
                            <span className="inline-flex items-center gap-1">
                              <span className="size-2 rounded-xs" style={{ backgroundColor: fromMeta.colorVar }} aria-hidden="true" />
                              {fromMeta.shortLabel}
                            </span>
                            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                            <span className="inline-flex items-center gap-1">
                              <span className="size-2 rounded-xs" style={{ backgroundColor: toMeta.colorVar }} aria-hidden="true" />
                              {toMeta.shortLabel}
                            </span>
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-mono text-xs text-muted-foreground">{item.changed_on}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </AnalyticsBlockCard>
  )
}
