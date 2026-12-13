import { describe, expect, it } from 'vitest'
import { barIndex, foldRows, nearestIndex, niceMax, shares, ticks, WEEKLY_THRESHOLD } from './scale'

describe('niceMax and ticks', () => {
  it('keeps a readable axis for small counts', () => {
    expect(niceMax(0)).toBe(4)
    expect(ticks(3)).toEqual([0, 1, 2, 3, 4])
  })

  it('rounds up to a 1, 2 or 5 step', () => {
    expect(niceMax(37)).toBe(40)
    expect(niceMax(130)).toBe(200)
    expect(ticks(130)).toEqual([0, 50, 100, 150, 200])
  })
})

describe('nearestIndex', () => {
  it('snaps the pointer to the closest data position', () => {
    expect(nearestIndex(0, 300, 4)).toBe(0)
    expect(nearestIndex(140, 300, 4)).toBe(1)
    expect(nearestIndex(300, 300, 4)).toBe(3)
  })

  it('stays inside the series', () => {
    expect(nearestIndex(-20, 300, 4)).toBe(0)
    expect(nearestIndex(999, 300, 4)).toBe(3)
    expect(nearestIndex(50, 300, 1)).toBe(0)
  })
})

describe('barIndex', () => {
  it('finds the bar under the pointer', () => {
    expect(barIndex(0, 300, 3)).toBe(0)
    expect(barIndex(150, 300, 3)).toBe(1)
    expect(barIndex(300, 300, 3)).toBe(2)
    expect(barIndex(-5, 300, 3)).toBe(0)
  })
})

describe('foldRows', () => {
  const day = (i: number) => ({ date: `d${i}`, values: { logins: 1, questions: 2 } })

  it('leaves up to three months daily', () => {
    const rows = Array.from({ length: WEEKLY_THRESHOLD }, (_, i) => day(i))
    expect(foldRows(rows)).toEqual({ rows, weekly: false })
  })

  it('sums longer periods by week, ending on the latest day', () => {
    const { rows, weekly } = foldRows(Array.from({ length: 365 }, (_, i) => day(i)))
    expect(weekly).toBe(true)
    expect(rows).toHaveLength(53)
    expect(rows.at(-1)).toEqual({ date: 'd364', values: { logins: 7, questions: 14 } })
    expect(rows[0]).toEqual({ date: 'd0', values: { logins: 1, questions: 2 } })
  })
})

describe('shares', () => {
  it('splits a whole and survives an empty one', () => {
    expect(shares([1, 3])).toEqual([0.25, 0.75])
    expect(shares([0, 0])).toEqual([0, 0])
  })
})
