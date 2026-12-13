import { describe, expect, it } from 'vitest'
import { serviceLevel } from './quality'

describe('serviceLevel', () => {
  it('stays neutral when nobody asked anything', () => {
    expect(serviceLevel(0, 0)).toBe('idle')
  })

  it('grades the success rate against the fixed thresholds', () => {
    expect(serviceLevel(100, 0.95)).toBe('healthy')
    expect(serviceLevel(100, 0.9)).toBe('watch')
    expect(serviceLevel(100, 0.8)).toBe('watch')
    expect(serviceLevel(100, 0.79)).toBe('degraded')
  })
})
