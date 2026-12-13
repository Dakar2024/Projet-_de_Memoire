import { describe, expect, it } from 'vitest'
import { mockAnalyticsExplorer, mockAnalyticsReclassifications, mockGeneDetail } from './analytics-store'

describe('mock analytics store', () => {
  it('matches the 18-gene 2026-10 snapshot totals', () => {
    const explorer = mockAnalyticsExplorer('2026-10')
    expect(explorer.genes).toHaveLength(18)
    expect(explorer.cells.reduce((sum, cell) => sum + cell[4], 0)).toBe(97192)
  })

  it('returns an empty reclassifications state', () => {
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
