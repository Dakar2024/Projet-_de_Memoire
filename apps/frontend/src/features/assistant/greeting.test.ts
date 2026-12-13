import { describe, expect, it } from 'vitest'
import { greetingPeriod } from './greeting'

describe('greetingPeriod', () => {
  it.each([5, 9, 12, 17])('says good day at %ih', (hour) => {
    expect(greetingPeriod(hour)).toBe('day')
  })

  it.each([18, 21, 23, 0, 4])('says good evening at %ih', (hour) => {
    expect(greetingPeriod(hour)).toBe('evening')
  })
})
