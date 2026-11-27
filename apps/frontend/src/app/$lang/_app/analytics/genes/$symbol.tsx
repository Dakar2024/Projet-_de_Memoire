import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { ArrowLeft } from 'lucide-react'
import { SIGNIFICANCE_CLASS_ORDER, SIGNIFICANCE_META } from '@/features/assistant/significance'
import {
  AnalyticsBlockCard,
  BlockEmpty,
  BlockError,
  BlockSkeleton,
  ClassStackedBar,
  SignificanceLegend,
  formatPercent,
} from '@/features/analytics/components/AnalyticsBlockState'
import { GeneHeader } from '@/features/analytics/components/GeneHeader'
import { ReviewStars } from '@/features/analytics/components/ReviewStars'
import { analyticsGeneDetailQuery } from '@/features/analytics/hooks'
import { DEFAULT_ARCHIVE, analyticsSearchSchema } from '@/features/analytics/schemas'
import { Button } from '@/shared/components/ui/button'

export const Route = createFileRoute('/$lang/_app/analytics/genes/$symbol')({
  validateSearch: analyticsSearchSchema,
  loaderDeps: ({ search }) => ({
    archive: search.archive ?? DEFAULT_ARCHIVE,
  }),
  loader: async ({ context, params, deps }) => {
    await context.queryClient.ensureQueryData(analyticsGeneDetailQuery(params.symbol, deps.archive))
  },
  head: ({ params }) => ({ meta: [{ title: `${params.symbol.toUpperCase()} · Analytique · Genomica` }] }),
  component: GeneDetailPage,
})

function GeneDetailPage() {
  const { t, i18n } = useLingui()
  const { lang, symbol } = Route.useParams()
  const { archive: rawArchive } = Route.useSearch()
  const archive = rawArchive ?? DEFAULT_ARCHIVE

  const query = useQuery(analyticsGeneDetailQuery(symbol, archive))

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <BlockSkeleton heightClass="h-40" rows={3} />
        <BlockSkeleton heightClass="h-56" rows={4} />
        <BlockSkeleton heightClass="h-56" rows={4} />
      </div>
    )
  }

  if (query.isError) {
    return <BlockError onRetry={() => query.refetch()} />
  }

  const gene = query.data
  if (!gene) {
    return (
      <div className="flex flex-col items-start gap-4">
        <BlockEmpty message={<Trans>Aucun gène trouvé pour le symbole « {symbol} ».</Trans>} />
        <Button asChild variant="outline" size="sm" className="gap-2">
          <Link to="/$lang/analytics" params={{ lang }}>
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <Trans>Retour à l’analytique</Trans>
          </Link>
        </Button>
      </div>
    )
  }

  const totalVariants = SIGNIFICANCE_CLASS_ORDER.reduce((sum, key) => sum + gene.by_class[key], 0)

  return (
    <div className="flex flex-col gap-6">
      <GeneHeader gene={gene} />

      <AnalyticsBlockCard
        title={<Trans>Répartition des variants par classe</Trans>}
        description={
          <Trans>
            {i18n.number(totalVariants)} variants recensés dans ClinVar ({archive}) pour {gene.symbol}.
          </Trans>
        }
      >
        {totalVariants === 0 ? (
          <BlockEmpty message={<Trans>Aucun variant recensé pour ce gène.</Trans>} />
        ) : (
          <div className="flex flex-col gap-4">
            <SignificanceLegend />
            <ClassStackedBar
              byClass={gene.by_class}
              total={totalVariants}
              ariaLabel={t`Répartition des ${i18n.number(totalVariants)} variants de ${gene.symbol}`}
            />
            <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {SIGNIFICANCE_CLASS_ORDER.map((key) => {
                const count = gene.by_class[key]
                const meta = SIGNIFICANCE_META[key]
                return (
                  <div key={key} className="rounded-xl border border-border/70 bg-muted/30 p-3">
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <span
                        className="size-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: meta.colorVar }}
                        aria-hidden="true"
                      />
                      {meta.shortLabel}
                    </dt>
                    <dd className="mt-1.5 text-base font-semibold tabular-nums text-foreground">
                      {i18n.number(count)}
                    </dd>
                    <dd className="text-[11px] tabular-nums text-muted-foreground">
                      {formatPercent(count, totalVariants, i18n.locale)}
                    </dd>
                  </div>
                )
              })}
            </dl>
          </div>
        )}
      </AnalyticsBlockCard>

      <ReviewStars
        items={gene.review_stars}
        title={<Trans>Niveaux de revue pour {gene.symbol}</Trans>}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AnalyticsBlockCard
          title={<Trans>Maladies liées</Trans>}
          description={<Trans>Identifiants OMIM, Orphanet, MONDO et modes de transmission.</Trans>}
        >
          {gene.diseases.length === 0 ? (
            <BlockEmpty message={<Trans>Aucune maladie liée enregistrée.</Trans>} />
          ) : (
            <ul className="flex flex-col divide-y divide-border/70" aria-label={t`Maladies liées à ${gene.symbol}`}>
              {gene.diseases.map((disease) => (
                <li key={disease.name} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-medium text-foreground">{disease.name}</span>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground">
                      {i18n.number(disease.variant_count)} <Trans>variants</Trans>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {disease.inheritance && (
                      <span className="rounded-md border border-border bg-background px-2 py-0.5 font-medium text-foreground">
                        {disease.inheritance}
                      </span>
                    )}
                    {disease.omim_id && <span className="font-mono">{disease.omim_id}</span>}
                    {disease.orpha_id && <span className="font-mono">{disease.orpha_id}</span>}
                    {disease.mondo_id && <span className="font-mono">{disease.mondo_id}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </AnalyticsBlockCard>

        <AnalyticsBlockCard
          title={<Trans>Phénotypes HPO associés</Trans>}
          description={<Trans>Manifestations cliniques et fréquence observée.</Trans>}
        >
          {gene.phenotypes.length === 0 ? (
            <BlockEmpty message={<Trans>Aucun phénotype HPO associé.</Trans>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" aria-label={t`Phénotypes HPO de ${gene.symbol}`}>
                <thead className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="pb-2 pr-3 font-medium"><Trans>HPO</Trans></th>
                    <th scope="col" className="pb-2 pr-3 font-medium"><Trans>Phénotype</Trans></th>
                    <th scope="col" className="pb-2 text-right font-medium"><Trans>Fréquence</Trans></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {gene.phenotypes.map((hp) => (
                    <tr key={hp.hpo_id}>
                      <td className="py-2.5 pr-3 font-mono text-xs text-primary">{hp.hpo_id}</td>
                      <td className="py-2.5 pr-3 font-medium text-foreground">{hp.name}</td>
                      <td className="py-2.5 text-right text-xs text-muted-foreground">{hp.frequency ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AnalyticsBlockCard>
      </div>
    </div>
  )
}
