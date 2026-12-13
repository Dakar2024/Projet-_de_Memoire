import { msg } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import { useState } from 'react'
import { SIGNIFICANCE_META, type SignificanceClass } from '@/features/assistant/significance'
import {
  sameSelection,
  type ExplorerView,
  type Selection,
  type Stars,
  type TypeGroup,
} from '@/features/analytics/explorer'
import { cn } from '@/lib/utils'
import { formatPercent } from './AnalyticsBlockState'

export type ChartProps = {
  view: ExplorerView
  selection: Selection | null
  onPick: (picked: Selection) => void
}

export const TYPE_LABELS: Record<TypeGroup, ReturnType<typeof msg>> = {
  snv: msg`SNV`,
  deletion: msg`Délétion`,
  duplication: msg`Duplication`,
  indel: msg`Indel`,
  insertion: msg`Insertion`,
  microsatellite: msg`Microsatellite`,
  other: msg`Autre`,
}

export const STAR_TITLES: Record<Stars, ReturnType<typeof msg>> = {
  0: msg`Aucune étoile`,
  1: msg`1 étoile`,
  2: msg`2 étoiles`,
  3: msg`3 étoiles`,
  4: msg`4 étoiles`,
}

const STAR_MEANINGS: Record<Stars, ReturnType<typeof msg>> = {
  0: msg`Pas de critère d'assertion fourni`,
  1: msg`Un seul laboratoire, avec critères`,
  2: msg`Plusieurs laboratoires concordants`,
  3: msg`Revu par un panel d'experts`,
  4: msg`Recommandation de pratique`,
}

/** Classes shown in the gene tooltip: "other" is rare and would only lengthen it. */
const TIP_CLASSES: readonly SignificanceClass[] = ['P', 'LP', 'VUS', 'LB', 'B', 'conflicting']

type Align = 'start' | 'center' | 'end'

/** Hover or keyboard-focus bubble; CSS only, aligned to the edge so it never leaves the card. */
function Tip({ align = 'center', children }: { align?: Align; children: React.ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none invisible absolute bottom-full z-20 mb-2 flex w-max max-w-[240px] flex-col gap-0.5 rounded-xl bg-foreground px-3 py-2 text-left text-xs font-normal text-background opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:visible group-hover/tip:opacity-100 group-focus-visible/tip:visible group-focus-visible/tip:opacity-100 motion-reduce:transition-none',
        align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2',
      )}
    >
      {children}
    </span>
  )
}

function alignOf(index: number, count: number): Align {
  if (index === 0) return 'start'
  return index === count - 1 ? 'end' : 'center'
}

function isDimmed(selection: Selection | null, dim: Selection['dim'], key: string | number): boolean {
  return selection !== null && selection.dim === dim && selection.key !== key
}

const HIT =
  'group/tip relative w-full rounded-lg text-left transition-[background-color,opacity] duration-150 hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none'

function useShareOf() {
  const { i18n } = useLingui()
  return {
    number: (value: number) => i18n.number(value),
    share: (part: number, total: number) => formatPercent(part, total, i18n.locale),
  }
}

export function GeneChart({ view, selection, onPick }: ChartProps) {
  const { t, i18n } = useLingui()
  const { number, share } = useShareOf()
  const max = Math.max(1, ...view.genes.map((gene) => gene.full))
  return (
    <ul className="flex flex-col gap-0.5" aria-label={t`Classification par gène`}>
      {view.genes.map((gene) => {
        const picked: Selection = { dim: 'gene', key: gene.key }
        const amount = gene.shown === gene.full ? t`${number(gene.full)} variants` : t`${number(gene.shown)} sur ${number(gene.full)}`
        return (
          <li key={gene.key}>
            <button
              type="button"
              onClick={() => onPick(picked)}
              aria-pressed={sameSelection(selection, picked)}
              aria-label={t`${gene.key}, ${amount}`}
              className={cn(
                HIT,
                'grid grid-cols-[64px_minmax(0,1fr)_64px] items-center gap-3 px-2 py-1.5 text-[13px]',
                sameSelection(selection, picked) && 'bg-muted',
                isDimmed(selection, 'gene', gene.key) && 'opacity-35',
              )}
            >
              <span className="font-mono font-semibold text-foreground">{gene.key}</span>
              <span className="flex h-3.5 overflow-hidden rounded bg-muted" style={{ width: `${Math.max(2, (100 * gene.full) / max)}%` }}>
                {view.classes.map(({ key }) => (
                  <span
                    key={key}
                    className={cn('h-full transition-[width,opacity] duration-300 motion-reduce:transition-none', isDimmed(selection, 'cls', key) && 'opacity-15')}
                    style={{
                      background: SIGNIFICANCE_META[key].colorVar,
                      width: `${gene.full ? (100 * (gene.byClass.get(key) ?? 0)) / gene.full : 0}%`,
                    }}
                  />
                ))}
              </span>
              <span className="text-right tabular-nums text-muted-foreground">{number(gene.shown)}</span>
              <Tip align="start">
                <span className="font-semibold">
                  {gene.key} · {amount}
                </span>
                {TIP_CLASSES.map((cls) => (
                  <span key={cls} className="flex items-center gap-2">
                    <span className="size-2 rounded-sm" style={{ background: SIGNIFICANCE_META[cls].colorVar }} />
                    <span className="flex-1">{i18n._(SIGNIFICANCE_META[cls].label)}</span>
                    <span className="tabular-nums">
                      {number(gene.byClass.get(cls) ?? 0)} · {share(gene.byClass.get(cls) ?? 0, gene.shown)}
                    </span>
                  </span>
                ))}
                <span className="mt-1 opacity-70">
                  <Trans>Clic : filtrer toute la page sur ce gène</Trans>
                </span>
              </Tip>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function ClassDonut({ view, selection, onPick }: ChartProps) {
  const { t, i18n } = useLingui()
  const { number, share } = useShareOf()
  const [hovered, setHovered] = useState<SignificanceClass | null>(null)
  const total = view.classes.reduce((sum, item) => sum + item.shown, 0)
  const focused = hovered ?? (selection?.dim === 'cls' ? selection.key : null)
  const focusedItem = view.classes.find((item) => item.key === focused)
  let offset = 0
  return (
    <div className="grid items-center gap-5 sm:grid-cols-[160px_minmax(0,1fr)]">
      <div className="relative mx-auto size-40">
        <svg viewBox="0 0 42 42" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="var(--muted)" strokeWidth="6" />
          {view.classes.map((item) => {
            const part = total ? (100 * item.shown) / total : 0
            const segment = (
              <circle
                key={item.key}
                cx="21"
                cy="21"
                r="15.9155"
                fill="none"
                pathLength={100}
                stroke={SIGNIFICANCE_META[item.key].colorVar}
                strokeWidth={focused === item.key ? 7.5 : 6}
                strokeDasharray={`${part} ${100 - part}`}
                strokeDashoffset={-offset}
                className={cn('cursor-pointer transition-[stroke-width,opacity] duration-150', isDimmed(selection, 'cls', item.key) && 'opacity-25')}
                onPointerEnter={() => setHovered(item.key)}
                onPointerLeave={() => setHovered(null)}
                onClick={() => onPick({ dim: 'cls', key: item.key })}
              />
            )
            offset += part
            return segment
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-semibold tabular-nums text-foreground">
            {focusedItem ? share(focusedItem.shown, total) : number(total)}
          </span>
          <span className="max-w-24 text-[11px] leading-tight text-muted-foreground">
            {focusedItem ? i18n._(SIGNIFICANCE_META[focusedItem.key].label) : t`variants`}
          </span>
        </div>
      </div>
      <ul className="flex flex-col gap-0.5" aria-label={t`Répartition des classifications`}>
        {view.classes.map((item) => {
          const picked: Selection = { dim: 'cls', key: item.key }
          const label = i18n._(SIGNIFICANCE_META[item.key].label)
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => onPick(picked)}
                onPointerEnter={() => setHovered(item.key)}
                onPointerLeave={() => setHovered(null)}
                onFocus={() => setHovered(item.key)}
                onBlur={() => setHovered(null)}
                aria-pressed={sameSelection(selection, picked)}
                className={cn(
                  HIT,
                  'grid grid-cols-[12px_minmax(0,1fr)_auto_56px] items-center gap-2 px-2 py-1.5 text-[13px]',
                  (sameSelection(selection, picked) || hovered === item.key) && 'bg-muted',
                  isDimmed(selection, 'cls', item.key) && 'opacity-40',
                )}
              >
                <span className="size-2.5 rounded-sm" style={{ background: SIGNIFICANCE_META[item.key].colorVar }} />
                <span className="truncate text-foreground">{label}</span>
                <span className="tabular-nums text-foreground">{number(item.shown)}</span>
                <span className="text-right tabular-nums text-muted-foreground">{share(item.shown, total)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const STAR_BAR_HEIGHT = 120

export function StarChart({ view, selection, onPick }: ChartProps) {
  const { t, i18n } = useLingui()
  const { number } = useShareOf()
  const max = Math.max(1, ...view.stars.map((star) => star.full))
  return (
    <ul className="grid grid-cols-5 items-end gap-2 sm:gap-4" aria-label={t`Niveau de preuve (étoiles ClinVar)`}>
      {view.stars.map((star, index) => {
        const picked: Selection = { dim: 'stars', key: star.key }
        const title = i18n._(STAR_TITLES[star.key])
        const amount = star.shown === star.full ? t`${number(star.full)} variants` : t`${number(star.shown)} sur ${number(star.full)} variants`
        return (
          <li key={star.key}>
            <button
              type="button"
              onClick={() => onPick(picked)}
              aria-pressed={sameSelection(selection, picked)}
              aria-label={t`${title}, ${amount}`}
              className={cn(
                HIT,
                'flex flex-col items-center gap-1.5 px-1 pt-2 pb-1',
                sameSelection(selection, picked) && 'bg-muted',
                isDimmed(selection, 'stars', star.key) && 'opacity-35',
              )}
            >
              <span className="text-xs tabular-nums text-muted-foreground">{number(star.shown)}</span>
              <span className="relative w-full max-w-12" style={{ height: STAR_BAR_HEIGHT }}>
                <span className="absolute inset-x-0 bottom-0 rounded-t-md bg-muted" style={{ height: `${Math.max(2, (STAR_BAR_HEIGHT * star.full) / max)}px` }} />
                <span
                  className={cn('absolute inset-x-0 bottom-0 rounded-t-md transition-[height] duration-300 motion-reduce:transition-none', star.key >= 3 ? 'bg-primary' : 'bg-primary/55')}
                  style={{ height: `${star.shown ? Math.max(2, (STAR_BAR_HEIGHT * star.shown) / max) : 0}px` }}
                />
              </span>
              <span className="text-xs text-foreground" aria-hidden="true">
                {star.key === 0 ? '0' : '★'.repeat(star.key)}
              </span>
              <Tip align={alignOf(index, view.stars.length)}>
                <span className="font-semibold">{title}</span>
                <span>{amount}</span>
                <span className="opacity-70">{i18n._(STAR_MEANINGS[star.key])}</span>
              </Tip>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Horizontal bars: the grey track is the panel, the coloured part what the selection keeps. */
function HorizontalBar({ full, shown, max }: { full: number; shown: number; max: number }) {
  return (
    <span className="relative block h-2 w-full overflow-hidden rounded bg-transparent">
      <span className="absolute inset-y-0 left-0 rounded bg-muted" style={{ width: `${(100 * full) / max}%` }} />
      <span
        className="absolute inset-y-0 left-0 rounded bg-primary transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: `${(100 * shown) / max}%` }}
      />
    </span>
  )
}

export function TypeChart({ view, selection, onPick }: ChartProps) {
  const { t, i18n } = useLingui()
  const { number, share } = useShareOf()
  const max = Math.max(1, ...view.types.map((type) => type.full))
  return (
    <ul className="flex flex-col gap-0.5" aria-label={t`Types de variation`}>
      {view.types.map((type) => {
        const picked: Selection = { dim: 'type', key: type.key }
        const label = i18n._(TYPE_LABELS[type.key])
        const amount = type.shown === type.full ? t`${number(type.full)} variants` : t`${number(type.shown)} sur ${number(type.full)} variants`
        return (
          <li key={type.key}>
            <button
              type="button"
              onClick={() => onPick(picked)}
              aria-pressed={sameSelection(selection, picked)}
              aria-label={t`${label}, ${amount}`}
              className={cn(
                HIT,
                'flex flex-col gap-1 px-2 py-1.5 text-xs',
                sameSelection(selection, picked) && 'bg-muted',
                isDimmed(selection, 'type', type.key) && 'opacity-35',
              )}
            >
              <span className="flex justify-between gap-2">
                <span className="text-foreground">{label}</span>
                <span className="tabular-nums text-muted-foreground">{number(type.shown)}</span>
              </span>
              <HorizontalBar full={type.full} shown={type.shown} max={max} />
              <Tip align="start">
                <span className="font-semibold">{label}</span>
                <span>
                  {amount} · {share(type.shown, view.total)}
                </span>
              </Tip>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function DiseaseChart({ view }: Pick<ChartProps, 'view'>) {
  const { t } = useLingui()
  const { number } = useShareOf()
  const max = Math.max(1, ...view.diseases.map((disease) => disease.full))
  if (view.diseases.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>Aucune maladie liée pour cette sélection.</Trans>
      </p>
    )
  }
  return (
    <ul className="flex flex-col gap-0.5" aria-label={t`Maladies les plus citées`}>
      {view.diseases.map((disease) => {
        const amount =
          disease.shown === disease.full
            ? t`${number(disease.full)} variants associés (MedGen)`
            : t`${number(disease.shown)} sur ${number(disease.full)} variants associés`
        return (
          <li key={disease.key} tabIndex={0} aria-label={`${disease.name}, ${amount}`} className={cn(HIT, 'flex flex-col gap-1 px-2 py-1.5 text-xs')}>
            <span className="flex justify-between gap-3">
              <span className="truncate text-foreground">{disease.name}</span>
              <span className="tabular-nums text-muted-foreground">{number(disease.shown)}</span>
            </span>
            <HorizontalBar full={disease.full} shown={disease.shown} max={max} />
            <Tip align="start">
              <span className="font-semibold">{disease.name}</span>
              <span>{amount}</span>
              <span className="opacity-70">MedGen {disease.key}</span>
            </Tip>
          </li>
        )
      })}
    </ul>
  )
}
