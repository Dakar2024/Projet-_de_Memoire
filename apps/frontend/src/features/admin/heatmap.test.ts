import { describe, expect, it } from 'vitest'
import { HEAT_SHADES, heatLevel } from './heatmap'

describe('heatLevel', () => {
  it('keeps the lightest shade for an empty hour', () => {
    expect(heatLevel(0, 10)).toBe(0)
    expect(heatLevel(0, 0)).toBe(0)
  })

  it('gives any question at least the first colour and the busiest hour the darkest', () => {
    expect(heatLevel(1, 100)).toBe(1)
    expect(heatLevel(100, 100)).toBe(HEAT_SHADES.length - 1)
    expect(heatLevel(50, 100)).toBe(3)
  })
})
