import { describe, expect, it } from 'vitest'
import { formatRelative } from './AdminUi'

const NOW = Date.parse('2026-12-08T12:00:00Z')
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()
// Intl separates the number and the unit with a narrow no-break space in French.
const relative = (value: string, locale: string) => formatRelative(value, locale, NOW).replace(/\s/g, ' ')

describe('formatRelative', () => {
  it('picks the largest unit that keeps a readable number', () => {
    expect(relative(ago(5), 'fr')).toBe('il y a 5 min')
    expect(relative(ago(2 * 60), 'fr')).toBe('il y a 2 h')
    expect(relative(ago(3 * 24 * 60), 'fr')).toBe('il y a 3 j')
  })

  it('says "now" rather than "0 minutes"', () => {
    expect(relative(ago(0), 'en')).toBe('now')
  })

  it('shows a dash for an unreadable date', () => {
    expect(formatRelative('not-a-date', 'fr', NOW)).toBe('—')
  })
})
