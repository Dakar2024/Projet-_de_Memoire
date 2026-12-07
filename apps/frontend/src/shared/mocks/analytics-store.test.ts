import { describe, expect, it } from 'vitest'
import {
  mockAnalyticsDiseases,
  mockAnalyticsGenes,
  mockAnalyticsOverview,
  mockAnalyticsReclassifications,
  mockAnalyticsReviewStatus,
  mockAnalyticsVariantTypes,
  mockGeneDetail,
} from './analytics-store'

describe('mock analytics store', () => {
  it('matches the 18-gene 2026-10 snapshot totals', () => {
    const all = mockAnalyticsOverview(undefined, '2026-10')
    expect(all.gene_count).toBe(18)
    expect(all.total_variants).toBe(97192)
    expect(all.by_class.P).toBe(19161)
    expect(all.by_class.LP).toBe(3002)
    expect(all.by_class.VUS).toBe(30650)

    const brca = mockAnalyticsOverview('breast_cancer', '2026-10')
    expect(brca.gene_count).toBe(12)
    expect(brca.total_variants).toBe(93615)

    const sickle = mockAnalyticsOverview('sickle_cell', '2026-10')
    expect(sickle.gene_count).toBe(6)
    expect(sickle.total_variants).toBe(3577)
  })

  it('sorts genes by descending total', () => {
    const { items } = mockAnalyticsGenes(undefined, '2026-10')
    expect(items).toHaveLength(18)
    for (let i = 1; i < items.length; i += 1) {
      expect(items[i - 1].total).toBeGreaterThanOrEqual(items[i].total)
    }
  })

  it('keeps review-status and variant-types totals consistent with panel totals', () => {
    const stars = mockAnalyticsReviewStatus('sickle_cell')
    expect(stars.items.reduce((sum, item) => sum + item.count, 0)).toBe(3577)

    const types = mockAnalyticsVariantTypes('sickle_cell')
    expect(types.by_type.reduce((sum, item) => sum + item.count, 0)).toBe(3577)
    expect(types.by_chromosome.reduce((sum, item) => sum + item.count, 0)).toBe(3577)
  })

  it('returns diseases and empty reclassifications state', () => {
    expect(mockAnalyticsDiseases('sickle_cell').items.length).toBeGreaterThan(0)
    const reclass = mockAnalyticsReclassifications()
    expect(reclass.available_from_next_archive).toBe(true)
    expect(reclass.by_month).toEqual([])
    expect(reclass.latest).toEqual([])
  })

  it('resolves gene detail case-insensitively and returns null for unknown symbols', () => {
    const hbb = mockGeneDetail('hbb')
    expect(hbb).not.toBeNull()
    expect(hbb?.symbol).toBe('HBB')
    expect(hbb?.diseases.length).toBeGreaterThan(0)
    expect(hbb?.phenotypes.length).toBeGreaterThan(0)

    expect(mockGeneDetail('UNKNOWN_GENE')).toBeNull()
  })
})
