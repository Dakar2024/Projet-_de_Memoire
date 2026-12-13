import { describe, expect, it } from 'vitest'
import { SIGNIFICANCE_CLASS_ORDER } from '@/features/assistant/significance'
import { buildView, toggleSelection, typeGroup, type AnalyticsExplorerResponse, type Selection } from './explorer'
import type { AnalyticsPanel } from './schemas'

const DATA: AnalyticsExplorerResponse = {
  archive: '2026-12',
  genes: [
    { symbol: 'BRCA1', panel: 'breast_cancer' },
    { symbol: 'BRCA2', panel: 'breast_cancer' },
    { symbol: 'HBB', panel: 'sickle_cell' },
  ],
  diseases: [
    { medgen_cui: 'C1', name: 'Hereditary breast ovarian cancer syndrome' },
    { medgen_cui: 'C2', name: 'Sickle cell anemia' },
  ],
  cells: [
    ['BRCA1', 'P', 3, 'single nucleotide variant', 10],
    ['BRCA1', 'VUS', 1, 'Deletion', 5],
    ['BRCA2', 'P', 1, 'Deletion', 20],
    ['BRCA2', 'B', null, 'Inversion', 2],
    ['HBB', 'P', 3, 'single nucleotide variant', 4],
  ],
  disease_cells: [
    ['BRCA1', 'P', 'C1', 8],
    ['BRCA2', 'P', 'C1', 15],
    ['HBB', 'P', 'C2', 4],
  ],
}

const view = (panel: AnalyticsPanel | undefined, selection: Selection | null) =>
  buildView(DATA, panel, selection, SIGNIFICANCE_CLASS_ORDER)

describe('buildView', () => {
  it('counts the whole archive without a selection, genes by volume', () => {
    const result = view(undefined, null)
    expect(result.total).toBe(41)
    expect(result.genes.map((gene) => [gene.key, gene.full])).toEqual([
      ['BRCA2', 22],
      ['BRCA1', 15],
      ['HBB', 4],
    ])
  })

  it('keeps only the genes of the chosen panel', () => {
    const result = view('sickle_cell', null)
    expect(result.total).toBe(4)
    expect(result.genes.map((gene) => gene.key)).toEqual(['HBB'])
    expect(result.diseases.map((disease) => disease.key)).toEqual(['C2'])
  })

  it('filters every other chart on a gene but keeps the gene chart whole', () => {
    const result = view(undefined, { dim: 'gene', key: 'BRCA1' })
    expect(result.total).toBe(15)
    expect(result.genes.find((gene) => gene.key === 'BRCA2')?.shown).toBe(22)
    expect(result.classes.find((item) => item.key === 'P')).toEqual({ key: 'P', full: 34, shown: 10 })
    expect(result.diseases).toEqual([{ key: 'C1', name: 'Hereditary breast ovarian cancer syndrome', shown: 8, full: 23 }])
  })

  it('leaves variants without a rating out of the stars chart only', () => {
    const result = view(undefined, null)
    expect(result.stars.map((star) => star.full)).toEqual([0, 25, 0, 14, 0])
    expect(result.total).toBe(41)
  })

  it('cannot filter diseases by stars or type, and says so', () => {
    const result = view(undefined, { dim: 'stars', key: 3 })
    expect(result.total).toBe(14)
    expect(result.diseasesFiltered).toBe(false)
    expect(result.diseases[0]).toMatchObject({ key: 'C1', shown: 23 })
  })

  it('groups rare variant types under "other"', () => {
    const result = view(undefined, { dim: 'type', key: 'other' })
    expect(result.total).toBe(2)
    expect(typeGroup('copy number gain')).toBe('other')
    expect(typeGroup('Deletion')).toBe('deletion')
  })
})

describe('toggleSelection', () => {
  it('selects, then clears on a second click on the same element', () => {
    const brca1 = { dim: 'gene', key: 'BRCA1' } as const
    expect(toggleSelection(null, brca1)).toEqual(brca1)
    expect(toggleSelection(brca1, brca1)).toBeNull()
    expect(toggleSelection(brca1, { dim: 'cls', key: 'P' })).toEqual({ dim: 'cls', key: 'P' })
  })
})
