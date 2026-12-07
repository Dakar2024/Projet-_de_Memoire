import { Trans, useLingui } from '@lingui/react/macro'
import type { AnalyticsVariantTypesResponse } from '@/features/analytics/schemas'
import { AnalyticsBlockCard, BlockEmpty, BlockError, BlockSkeleton, formatPercent } from './AnalyticsBlockState'

type VariantTypesProps = {
  data?: AnalyticsVariantTypesResponse
  isPending: boolean
  isError: boolean
  onRetry: () => void
}

const VARIANT_TYPE_LABELS: Record<string, string> = {
  'single nucleotide variant': 'SNV (variant nucléotidique simple)',
  Deletion: 'Délétion',
  Duplication: 'Duplication',
  Insertion: 'Insertion',
  Indel: 'Indel',
  Microsatellite: 'Microsatellite',
}

export function VariantTypes({ data, isPending, isError, onRetry }: VariantTypesProps) {
  const { t, i18n } = useLingui()

  const types = data ? [...data.by_type].sort((a, b) => b.count - a.count) : []
  const totalTypes = types.reduce((sum, item) => sum + item.count, 0)
  const maxType = types.length > 0 ? Math.max(...types.map((item) => item.count)) : 0

  const chromosomes = data?.by_chromosome ?? []
  const maxChr = chromosomes.length > 0 ? Math.max(...chromosomes.map((item) => item.count)) : 0

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <AnalyticsBlockCard
        title={<Trans>Types de variation</Trans>}
        description={<Trans>Nature moléculaire des variants recensés dans ClinVar.</Trans>}
      >
        {isPending ? (
          <BlockSkeleton heightClass="h-56" rows={5} />
        ) : isError ? (
          <BlockError onRetry={onRetry} />
        ) : types.length === 0 ? (
          <BlockEmpty message={<Trans>Aucun type de variation disponible.</Trans>} />
        ) : (
          <ul className="flex flex-col gap-3" aria-label={t`Variants par type`}>
            {types.map((item) => {
              const label = i18n.locale === 'fr' ? (VARIANT_TYPE_LABELS[item.type] ?? item.type) : item.type
              const widthPct = maxType > 0 ? (item.count / maxType) * 100 : 0
              const share = formatPercent(item.count, totalTypes, i18n.locale)
              return (
                <li key={item.type} className="flex flex-col gap-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-foreground">{label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      <strong className="font-semibold text-foreground">{i18n.number(item.count)}</strong> ({share})
                    </span>
                  </div>
                  <div
                    role="img"
                    aria-label={`${label} : ${i18n.number(item.count)} (${share})`}
                    className="h-3 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--sig-lb)] transition-all"
                      style={{ width: `${Math.max(item.count > 0 ? 2 : 0, widthPct)}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </AnalyticsBlockCard>

      <AnalyticsBlockCard
        title={<Trans>Chromosomes</Trans>}
        description={<Trans>Nombre de variants par chromosome portant les gènes du panel.</Trans>}
      >
        {isPending ? (
          <BlockSkeleton heightClass="h-56" rows={5} />
        ) : isError ? (
          <BlockError onRetry={onRetry} />
        ) : chromosomes.length === 0 ? (
          <BlockEmpty message={<Trans>Aucune donnée chromosomique disponible.</Trans>} />
        ) : (
          <div className="flex flex-col gap-3">
            <div
              role="img"
              aria-label={t`Répartition des variants sur ${chromosomes.length} chromosomes`}
              className="flex h-48 items-end gap-2 border-b border-border px-1 pt-4"
            >
              {chromosomes.map((chr) => {
                const heightPct = maxChr > 0 ? Math.max(4, (chr.count / maxChr) * 100) : 0
                return (
                  <div
                    key={chr.chromosome}
                    className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                    title={`Chr ${chr.chromosome}: ${i18n.number(chr.count)}`}
                  >
                    <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
                      {i18n.number(chr.count)}
                    </span>
                    <div
                      className="w-full max-w-10 rounded-t-md bg-primary/85 transition-opacity hover:opacity-100"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                )
              })}
            </div>
            <div className="flex items-center gap-2 px-1">
              {chromosomes.map((chr) => (
                <span key={chr.chromosome} className="min-w-0 flex-1 text-center font-mono text-xs font-medium text-foreground">
                  {chr.chromosome}
                </span>
              ))}
            </div>
          </div>
        )}
      </AnalyticsBlockCard>
    </div>
  )
}
