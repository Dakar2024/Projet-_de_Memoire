import { describe, expect, it } from 'vitest'
import { COUNT_DURATION_MS, COUNT_STAGGER_MS, countedValue, formatArchive, monthFlipAt, previousArchive } from './count-up'

describe('countedValue', () => {
  it('starts at zero, waits its turn and ends on the target', () => {
    expect(countedValue(98104, 0, 0)).toBe(0)
    expect(countedValue(98104, 1, COUNT_STAGGER_MS - 1)).toBe(0)
    expect(countedValue(98104, 0, COUNT_DURATION_MS)).toBe(98104)
    expect(countedValue(419, 3, Number.POSITIVE_INFINITY)).toBe(419)
  })

  it('climbs fast first, then slows down', () => {
    const half = countedValue(1000, 0, COUNT_DURATION_MS / 2)
    expect(half).toBeGreaterThan(500)
    expect(half).toBeLessThan(1000)
  })
})

describe('archive month', () => {
  it('flips once every figure has finished counting', () => {
    expect(monthFlipAt(4)).toBeGreaterThan(3 * COUNT_STAGGER_MS + COUNT_DURATION_MS)
  })

  it('goes back one month, across the year too', () => {
    expect(previousArchive('2026-12')).toBe('2026-11')
    expect(previousArchive('2027-01')).toBe('2026-12')
  })

  it('reads the month in the visitor language', () => {
    expect(formatArchive('2026-12', 'fr')).toBe('déc. 2026')
    expect(formatArchive('2026-12', 'en')).toBe('Dec 2026')
  })
})
