import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { Diseases } from '@/features/analytics/components/Diseases'
import { GeneStackedBars } from '@/features/analytics/components/GeneStackedBars'
import { KpiCards } from '@/features/analytics/components/KpiCards'
import { ReclassificationChart } from '@/features/analytics/components/ReclassificationChart'
import { ReviewStars } from '@/features/analytics/components/ReviewStars'
import { VariantTypes } from '@/features/analytics/components/VariantTypes'
import {
  analyticsDiseasesQuery,
  analyticsGenesQuery,
  analyticsOverviewQuery,
  analyticsReclassificationsQuery,
  analyticsReviewStatusQuery,
  analyticsVariantTypesQuery,
} from '@/features/analytics/hooks'
import { analyticsSearchSchema, type AnalyticsPanel } from '@/features/analytics/schemas'

export const Route = createFileRoute('/$lang/_app/_workspace/analytics/')({
  validateSearch: analyticsSearchSchema,
  loaderDeps: ({ search }) => ({
    panel: search.panel,
    archive: search.archive,
  }),
  loader: async ({ context, deps }) => {
    await Promise.allSettled([
      context.queryClient.ensureQueryData(analyticsOverviewQuery(deps.panel, deps.archive)),
      context.queryClient.ensureQueryData(analyticsGenesQuery(deps.panel, deps.archive)),
      context.queryClient.ensureQueryData(analyticsReviewStatusQuery(deps.panel, deps.archive)),
      context.queryClient.ensureQueryData(analyticsVariantTypesQuery(deps.panel, deps.archive)),
      context.queryClient.ensureQueryData(analyticsDiseasesQuery(deps.panel, deps.archive)),
      context.queryClient.ensureQueryData(analyticsReclassificationsQuery(deps.panel, deps.archive)),
    ])
  },
  head: () => ({ meta: [{ title: 'Analytique · Genomica' }] }),
  component: AnalyticsOverviewPage,
})

function AnalyticsOverviewPage() {
  const { t } = useLingui()
  const { panel, archive } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })

  const overview = useQuery(analyticsOverviewQuery(panel, archive))
  const genes = useQuery(analyticsGenesQuery(panel, archive))
  const reviewStatus = useQuery(analyticsReviewStatusQuery(panel, archive))
  const variantTypes = useQuery(analyticsVariantTypesQuery(panel, archive))
  const diseases = useQuery(analyticsDiseasesQuery(panel, archive))
  const reclassifications = useQuery(analyticsReclassificationsQuery(panel, archive))
  // The Gold keeps the latest archive only, so the list is the one the backend answered with.
  const archives = overview.data ? [overview.data.archive] : []

  function updateFilters(next: { panel?: AnalyticsPanel; archive?: string }) {
    navigate({
      search: (prev) => ({
        panel: 'panel' in next ? next.panel : prev.panel,
        archive: 'archive' in next ? next.archive : prev.archive,
      }),
      replace: true,
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            <Trans>Analytique ClinVar</Trans>
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            <Trans>
              Vue d’ensemble des variants publiés sur nos 18 gènes de panel. Cliquez sur un gène pour accéder à sa fiche
              clinique et phénotypique.
            </Trans>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            <span><Trans>Panel</Trans></span>
            <select
              aria-label={t`Filtrer par panel`}
              value={panel ?? ''}
              onChange={(event) => {
                const value = event.target.value
                updateFilters({ panel: value === '' ? undefined : (value as AnalyticsPanel) })
              }}
              className="min-h-10 rounded-xl border border-input bg-card px-3 text-sm font-medium text-foreground shadow-xs outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            >
              <option value="">{t`Tous`}</option>
              <option value="breast_cancer">{t`Cancer du sein`}</option>
              <option value="sickle_cell">{t`Drépanocytose`}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            <span><Trans>Archive</Trans></span>
            <select
              aria-label={t`Choisir l'archive ClinVar`}
              value={archive ?? overview.data?.archive ?? ''}
              onChange={(event) => updateFilters({ archive: event.target.value })}
              className="min-h-10 rounded-xl border border-input bg-card px-3 font-mono text-sm font-medium text-foreground shadow-xs outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            >
              {archives.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Bloc A : Bandeau d'indicateurs */}
      <KpiCards
        data={overview.data}
        isPending={overview.isPending}
        isError={overview.isError}
        onRetry={() => overview.refetch()}
      />

      {/* Bloc B : Variants par gène */}
      <GeneStackedBars
        data={genes.data}
        isPending={genes.isPending}
        isError={genes.isError}
        onRetry={() => genes.refetch()}
      />

      {/* Bloc C : Niveaux de revue */}
      <ReviewStars
        items={reviewStatus.data?.items}
        isPending={reviewStatus.isPending}
        isError={reviewStatus.isError}
        onRetry={() => reviewStatus.refetch()}
      />

      {/* Blocs D & E : Types de variation et Chromosomes */}
      <VariantTypes
        data={variantTypes.data}
        isPending={variantTypes.isPending}
        isError={variantTypes.isError}
        onRetry={() => variantTypes.refetch()}
      />

      {/* Bloc F : Maladies */}
      <Diseases
        data={diseases.data}
        isPending={diseases.isPending}
        isError={diseases.isError}
        onRetry={() => diseases.refetch()}
      />

      {/* Bloc G : Reclassifications */}
      <ReclassificationChart
        data={reclassifications.data}
        isPending={reclassifications.isPending}
        isError={reclassifications.isError}
        onRetry={() => reclassifications.refetch()}
      />
    </div>
  )
}
