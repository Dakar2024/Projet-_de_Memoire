import { describe, expect, it } from 'vitest'
import { CHART, chartGeometry, scaleTop } from './line-chart'

describe('chartGeometry', () => {
  it('spreads the points across the plot and keeps head room above the highest', () => {
    const { points, grid } = chartGeometry([0, 10, 20])
    expect(points.map((point) => point.x)).toEqual([CHART.left, (CHART.left + CHART.right) / 2, CHART.right])
    expect(points[0].y).toBe(CHART.bottom)
    expect(points[2].y).toBeGreaterThan(CHART.top)
    expect(grid.map((line) => line.label)).toEqual([0, 8, 16, 24])
  })

  it('draws a flat baseline when nobody was connected', () => {
    const { points, grid, area } = chartGeometry([0, 0, 0])
    expect(points.every((point) => point.y === CHART.bottom)).toBe(true)
    expect(grid.map((line) => line.label)).toEqual([0, 1, 2, 3])
    expect(area.endsWith('Z')).toBe(true)
  })

  it('returns no path for an empty series', () => {
    expect(chartGeometry([]).line).toBe('')
  })

  it('rounds the axis top up to a whole number per third', () => {
    expect(scaleTop(0)).toBe(3)
    expect(scaleTop(1)).toBe(3)
    expect(scaleTop(4)).toBe(6)
    expect(scaleTop(20)).toBe(24)
  })
})
