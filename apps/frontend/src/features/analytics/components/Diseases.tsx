import { Trans, useLingui } from '@lingui/react/macro'
import type { AnalyticsDiseasesResponse } from '@/features/analytics/schemas'
import { AnalyticsBlockCard, BlockEmpty, BlockError, BlockSkeleton } from './AnalyticsBlockState'

type DiseasesProps = {
  data?: AnalyticsDiseasesResponse
  isPending: boolean
  isError: boolean
  onRetry: () => void
}

export function Diseases({ data, isPending, isError, onRetry }: DiseasesProps) {
  const { t, i18n } = useLingui()
  const items = data ? [...data.items].sort((a, b) => b.variant_count - a.variant_count) : []
  const maxCount = items.length > 0 ? Math.max(...items.map((item) => item.variant_count)) : 0

  return (
    <AnalyticsBlockCard
      title={<Trans>Maladies associées</Trans>}
      description={<Trans>Principales conditions cliniques liées aux variants du panel, triées par volume.</Trans>}
    >
      {isPending ? (
        <BlockSkeleton heightClass="h-64" rows={5} />
      ) : isError ? (
        <BlockError onRetry={onRetry} />
      ) : items.length === 0 ? (
        <BlockEmpty message={<Trans>Aucune maladie associée pour ces filtres.</Trans>} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm" aria-label={t`Variants par maladie`}>
            <thead className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th scope="col" className="pb-2.5 pr-4 font-medium">
                  <Trans>Maladie</Trans>
                </th>
                <th scope="col" className="pb-2.5 pr-4 font-medium">
                  <Trans>MedGen</Trans>
                </th>
                <th scope="col" className="pb-2.5 text-right font-medium">
                  <Trans>Variants</Trans>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {items.map((disease) => {
                const widthPct = maxCount > 0 ? (disease.variant_count / maxCount) * 100 : 0
                return (
                  <tr key={`${disease.medgen_cui}-${disease.name}`} className="transition-colors hover:bg-muted/40">
                    <td className="py-3 pr-4">
                      <div className="flex flex-col gap-1.5">
                        <span className="font-medium text-foreground">{disease.name}</span>
                        <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <div
                            className="h-full rounded-full bg-primary/75"
                            style={{ width: `${Math.max(2, widthPct)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">{disease.medgen_cui}</td>
                    <td className="py-3 text-right font-semibold tabular-nums text-foreground">
                      {i18n.number(disease.variant_count)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </AnalyticsBlockCard>
  )
}
