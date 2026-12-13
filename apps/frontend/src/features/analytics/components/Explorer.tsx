import { Link, useParams } from '@tanstack/react-router'
import { Trans, useLingui } from '@lingui/react/macro'
import { ArrowRight, Info, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { SIGNIFICANCE_CLASS_ORDER, SIGNIFICANCE_META } from '@/features/assistant/significance'
import { buildView, toggleSelection, type AnalyticsExplorerResponse, type Selection } from '@/features/analytics/explorer'
import type { AnalyticsPanel } from '@/features/analytics/schemas'
import { cn } from '@/lib/utils'
import { AnalyticsBlockCard, formatPercent } from './AnalyticsBlockState'
import { ClassDonut, DiseaseChart, GeneChart, STAR_TITLES, StarChart, TYPE_LABELS, TypeChart } from './ExplorerCharts'

type ExplorerProps = {
  data: AnalyticsExplorerResponse
  panel: AnalyticsPanel | undefined
  onPanelChange: (panel: AnalyticsPanel | undefined) => void
}

/** Cross-filtered analytics: one click on a gene, class, star level or type filters every other chart. */
export function Explorer({ data, panel, onPanelChange }: ExplorerProps) {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang' })
  const [selection, setSelection] = useState<Selection | null>(null)
  const view = useMemo(() => buildView(data, panel, selection, SIGNIFICANCE_CLASS_ORDER), [data, panel, selection])

  const pick = (picked: Selection) => setSelection((current) => toggleSelection(current, picked))
  const changePanel = (next: AnalyticsPanel | undefined) => {
    // A gene of the other panel would leave every chart empty.
    setSelection(null)
    onPanelChange(next)
  }

  const selectionName =
    selection === null
      ? ''
      : selection.dim === 'gene'
        ? t`Gène ${selection.key}`
        : selection.dim === 'cls'
          ? i18n._(SIGNIFICANCE_META[selection.key].label)
          : selection.dim === 'stars'
            ? i18n._(STAR_TITLES[selection.key])
            : t`Type ${i18n._(TYPE_LABELS[selection.key])}`

  const count = (cls: 'P' | 'LP' | 'VUS' | 'conflicting') => view.byClass.get(cls) ?? 0
  const pathogenic = count('P') + count('LP')
  const kpis = [
    { label: t`Variants`, value: i18n.number(view.total), part: view.total, color: 'var(--foreground)', sub: selection ? t`sélection : ${selectionName}` : t`${view.genes.length} gènes` },
    { label: t`Pathogènes (P + LP)`, value: formatPercent(pathogenic, view.total, i18n.locale), part: pathogenic, color: SIGNIFICANCE_META.P.colorVar, sub: t`${i18n.number(pathogenic)} variants` },
    { label: t`VUS`, value: formatPercent(count('VUS'), view.total, i18n.locale), part: count('VUS'), color: SIGNIFICANCE_META.VUS.colorVar, sub: t`${i18n.number(count('VUS'))} à signification incertaine` },
    { label: t`Conflictuels`, value: formatPercent(count('conflicting'), view.total, i18n.locale), part: count('conflicting'), color: SIGNIFICANCE_META.conflicting.colorVar, sub: t`${i18n.number(count('conflicting'))} en désaccord entre laboratoires` },
  ]

  const panels: { id: AnalyticsPanel | undefined; label: string }[] = [
    { id: undefined, label: t`Tous les gènes` },
    { id: 'breast_cancer', label: t`Cancer du sein` },
    { id: 'sickle_cell', label: t`Drépanocytose` },
  ]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t`Panel`}>
        {panels.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => changePanel(item.id)}
            aria-pressed={panel === item.id}
            className={cn(
              'min-h-10 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              panel === item.id ? 'bg-primary text-primary-foreground' : 'bg-muted/60 text-foreground hover:bg-muted',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        role="status"
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-primary/10 px-4 py-2.5 text-sm',
          selection === null && 'sr-only',
        )}
      >
        {selection !== null && (
          <>
            <span className="text-muted-foreground">
              <Trans>Sélection :</Trans>
            </span>
            <span className="font-semibold text-foreground">{selectionName}</span>
            <span className="text-xs text-muted-foreground">
              <Trans>Tous les graphiques sont filtrés. Cliquez à nouveau sur l'élément pour annuler.</Trans>
            </span>
            <span className="ml-auto flex flex-wrap gap-2">
              {selection.dim === 'gene' && (
                <Link
                  to="/$lang/analytics/genes/$symbol"
                  params={{ lang, symbol: selection.key }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-medium text-primary hover:bg-primary/10"
                >
                  <Trans>Fiche du gène</Trans>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelection(null)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-medium text-foreground hover:bg-primary/10"
              >
                <Trans>Effacer</Trans>
                <X className="size-4" aria-hidden="true" />
              </button>
            </span>
          </>
        )}
      </div>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t`Indicateurs`}>
        {kpis.map((kpi) => (
          <li key={kpi.label} className="flex flex-col gap-1.5 rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="size-2.5 rounded-sm" style={{ background: kpi.color }} />
              {kpi.label}
            </span>
            <span className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">{kpi.value}</span>
            <span className="h-1.5 overflow-hidden rounded bg-muted">
              <span
                className="block h-full rounded transition-[width] duration-300 motion-reduce:transition-none"
                style={{ background: kpi.color, width: `${view.total ? (100 * kpi.part) / view.total : 0}%` }}
              />
            </span>
            <span className="text-xs text-muted-foreground">{kpi.sub}</span>
          </li>
        ))}
      </ul>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <AnalyticsBlockCard
          title={<Trans>Classification par gène</Trans>}
          description={<Trans>Survolez une barre pour le détail ; cliquez pour filtrer toute la page.</Trans>}
        >
          <GeneChart view={view} selection={selection} onPick={pick} />
        </AnalyticsBlockCard>
        <div className="flex flex-col gap-5">
          <AnalyticsBlockCard title={<Trans>Répartition des classifications</Trans>}>
            <ClassDonut view={view} selection={selection} onPick={pick} />
          </AnalyticsBlockCard>
          <AnalyticsBlockCard
            title={<Trans>Niveau de preuve (étoiles ClinVar)</Trans>}
            description={<Trans>Les variants sans statut évaluable ne figurent pas ici.</Trans>}
          >
            <StarChart view={view} selection={selection} onPick={pick} />
          </AnalyticsBlockCard>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <AnalyticsBlockCard title={<Trans>Types de variation</Trans>}>
          <TypeChart view={view} selection={selection} onPick={pick} />
        </AnalyticsBlockCard>
        <AnalyticsBlockCard
          title={<Trans>Maladies les plus citées</Trans>}
          description={
            view.diseasesFiltered ? (
              <Trans>Filtrées par gène et par classe.</Trans>
            ) : (
              <Trans>Ce filtre ne s'applique pas aux maladies : elles sont reliées par gène et par classe.</Trans>
            )
          }
        >
          <DiseaseChart view={view} />
        </AnalyticsBlockCard>
      </div>

      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <Trans>
          Données issues de ClinVar (archive du mois indiqué). Ces chiffres décrivent des variants publiés, pas des
          patients, et ne constituent pas un diagnostic.
        </Trans>
      </p>
    </div>
  )
}
