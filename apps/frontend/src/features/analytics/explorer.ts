import type { SignificanceClass } from '@/features/assistant/significance'
import type { AnalyticsPanel } from './schemas'

/** gene, class, review stars (null when ClinVar gives no rating), variant type, variant count. */
export type ExplorerCell = [string, SignificanceClass, Stars | null, string, number]
/** gene, class, MedGen CUI, number of distinct variants linked to that disease. */
export type ExplorerDiseaseCell = [string, SignificanceClass, string, number]
export type Stars = 0 | 1 | 2 | 3 | 4

export type AnalyticsExplorerResponse = {
  archive: string
  genes: { symbol: string; panel: AnalyticsPanel }[]
  diseases: { medgen_cui: string; name: string }[]
  cells: ExplorerCell[]
  disease_cells: ExplorerDiseaseCell[]
}

export type TypeGroup = 'snv' | 'deletion' | 'duplication' | 'indel' | 'insertion' | 'microsatellite' | 'other'

export const TYPE_GROUPS: readonly TypeGroup[] = [
  'snv',
  'deletion',
  'duplication',
  'indel',
  'insertion',
  'microsatellite',
  'other',
]

// ClinVar's own type names; the rare ones (inversions, copy-number changes) share one bar.
const TYPE_GROUP_OF: Record<string, TypeGroup> = {
  'single nucleotide variant': 'snv',
  deletion: 'deletion',
  duplication: 'duplication',
  indel: 'indel',
  insertion: 'insertion',
  microsatellite: 'microsatellite',
}

export function typeGroup(variantType: string): TypeGroup {
  return TYPE_GROUP_OF[variantType.toLowerCase()] ?? 'other'
}

export const STAR_LEVELS: readonly Stars[] = [0, 1, 2, 3, 4]

export type Selection =
  | { dim: 'gene'; key: string }
  | { dim: 'cls'; key: SignificanceClass }
  | { dim: 'stars'; key: Stars }
  | { dim: 'type'; key: TypeGroup }

export type Dimension = Selection['dim']

function matches(cell: ExplorerCell, selection: Selection): boolean {
  switch (selection.dim) {
    case 'gene':
      return cell[0] === selection.key
    case 'cls':
      return cell[1] === selection.key
    case 'stars':
      return cell[2] === selection.key
    case 'type':
      return typeGroup(cell[3]) === selection.key
  }
}

export function sameSelection(a: Selection | null, b: Selection): boolean {
  return a !== null && a.dim === b.dim && a.key === b.key
}

/** Clicking the selected element again clears it, as in Power BI. */
export function toggleSelection(current: Selection | null, picked: Selection): Selection | null {
  return sameSelection(current, picked) ? null : picked
}

function sumBy<K extends string | number>(cells: readonly ExplorerCell[], keyOf: (cell: ExplorerCell) => K | null) {
  const totals = new Map<K, number>()
  for (const cell of cells) {
    const key = keyOf(cell)
    if (key !== null) totals.set(key, (totals.get(key) ?? 0) + cell[4])
  }
  return totals
}

/** What one chart shows: `full` is the panel, `shown` what the selection keeps of it. */
export type Series<K> = { key: K; full: number; shown: number }

export type ExplorerView = {
  total: number
  byClass: Map<SignificanceClass, number>
  genes: (Series<string> & { byClass: Map<SignificanceClass, number> })[]
  classes: Series<SignificanceClass>[]
  stars: Series<Stars>[]
  types: Series<TypeGroup>[]
  diseases: (Series<string> & { name: string })[]
  /** Diseases are linked by gene and class only: a star or type selection cannot filter them. */
  diseasesFiltered: boolean
}

export const TOP_DISEASES = 10

function series<K extends string | number>(keys: readonly K[], full: Map<K, number>, shown: Map<K, number>): Series<K>[] {
  return keys.map((key) => ({ key, full: full.get(key) ?? 0, shown: shown.get(key) ?? 0 }))
}

/**
 * Every chart of the page from one cube. A chart is never filtered by its own selection:
 * it stays whole and the page dims what is not selected, so the reader still sees the context.
 */
export function buildView(
  data: AnalyticsExplorerResponse,
  panel: AnalyticsPanel | undefined,
  selection: Selection | null,
  classOrder: readonly SignificanceClass[],
): ExplorerView {
  const genes = data.genes.filter((gene) => panel === undefined || gene.panel === panel).map((gene) => gene.symbol)
  const inPanel = new Set(genes)
  const cells = data.cells.filter((cell) => inPanel.has(cell[0]))
  const keep = (own: Dimension | null) =>
    selection === null || selection.dim === own ? cells : cells.filter((cell) => matches(cell, selection))

  const selected = keep(null)
  const byClass = sumBy(selected, (cell) => cell[1])
  const total = [...byClass.values()].reduce((sum, count) => sum + count, 0)

  const geneShown = keep('gene')
  const geneFull = sumBy(cells, (cell) => cell[0])
  const geneTotals = sumBy(geneShown, (cell) => cell[0])
  const geneSeries = genes
    .map((symbol) => ({
      key: symbol,
      full: geneFull.get(symbol) ?? 0,
      shown: geneTotals.get(symbol) ?? 0,
      byClass: sumBy(
        geneShown.filter((cell) => cell[0] === symbol),
        (cell) => cell[1],
      ),
    }))
    .sort((a, b) => b.full - a.full || a.key.localeCompare(b.key))

  const diseasesFiltered = selection === null || selection.dim === 'gene' || selection.dim === 'cls'
  const diseaseCells = data.disease_cells.filter(
    (cell) =>
      inPanel.has(cell[0]) &&
      (selection?.dim === 'gene' ? cell[0] === selection.key : selection?.dim === 'cls' ? cell[1] === selection.key : true),
  )
  const diseaseFull = new Map<string, number>()
  const diseaseShown = new Map<string, number>()
  for (const cell of data.disease_cells) {
    if (inPanel.has(cell[0])) diseaseFull.set(cell[2], (diseaseFull.get(cell[2]) ?? 0) + cell[3])
  }
  for (const cell of diseaseCells) diseaseShown.set(cell[2], (diseaseShown.get(cell[2]) ?? 0) + cell[3])
  const names = new Map(data.diseases.map((disease) => [disease.medgen_cui, disease.name]))
  const diseases = [...diseaseShown.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP_DISEASES)
    .map(([cui, shown]) => ({ key: cui, name: names.get(cui) ?? cui, shown, full: diseaseFull.get(cui) ?? shown }))

  return {
    total,
    byClass,
    genes: geneSeries,
    classes: series(classOrder, sumBy(cells, (cell) => cell[1]), sumBy(keep('cls'), (cell) => cell[1])),
    stars: series(STAR_LEVELS, sumBy(cells, (cell) => cell[2]), sumBy(keep('stars'), (cell) => cell[2])),
    types: series(TYPE_GROUPS, sumBy(cells, (cell) => typeGroup(cell[3])), sumBy(keep('type'), (cell) => typeGroup(cell[3]))),
    diseases,
    diseasesFiltered,
  }
}
