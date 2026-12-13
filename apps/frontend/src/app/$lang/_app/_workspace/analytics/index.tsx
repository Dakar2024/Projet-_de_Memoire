import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Trans } from '@lingui/react/macro'
import { BlockError, BlockSkeleton } from '@/features/analytics/components/AnalyticsBlockState'
import { Explorer } from '@/features/analytics/components/Explorer'
import { ReclassificationChart } from '@/features/analytics/components/ReclassificationChart'
import { analyticsExplorerQuery, analyticsReclassificationsQuery } from '@/features/analytics/hooks'
import { analyticsSearchSchema, type AnalyticsPanel } from '@/features/analytics/schemas'

export const Route = createFileRoute('/$lang/_app/_workspace/analytics/')({
  validateSearch: analyticsSearchSchema,
  loaderDeps: ({ search }) => ({
    panel: search.panel,
    archive: search.archive,
  }),
  loader: async ({ context, deps }) => {
    await Promise.allSettled([
      context.queryClient.ensureQueryData(analyticsExplorerQuery(deps.archive)),
      context.queryClient.ensureQueryData(analyticsReclassificationsQuery(deps.panel, deps.archive)),
    ])
  },
  head: () => ({ meta: [{ title: 'Analytique · Genomica' }] }),
  component: AnalyticsOverviewPage,
})

function AnalyticsOverviewPage() {
  const { panel, archive } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const explorer = useQuery(analyticsExplorerQuery(archive))
  const reclassifications = useQuery(analyticsReclassificationsQuery(panel, archive))

  function changePanel(next: AnalyticsPanel | undefined) {
    navigate({ search: (prev) => ({ ...prev, panel: next }), replace: true })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          <Trans>Analytique ClinVar</Trans>
        </h1>
        {explorer.data && (
          <p className="text-sm text-muted-foreground">
            <Trans>
              Archive {explorer.data.archive} · {explorer.data.genes.length} gènes · {explorer.data.diseases.length} maladies
            </Trans>
          </p>
        )}
      </div>

      {explorer.isPending ? (
        <BlockSkeleton heightClass="h-96" rows={8} />
      ) : explorer.isError ? (
        <BlockError onRetry={() => explorer.refetch()} />
      ) : (
        <Explorer data={explorer.data} panel={panel} onPanelChange={changePanel} />
      )}

      <ReclassificationChart
        data={reclassifications.data}
        isPending={reclassifications.isPending}
        isError={reclassifications.isError}
        onRetry={() => reclassifications.refetch()}
      />
    </div>
  )
}
