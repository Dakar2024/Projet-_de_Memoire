import { describe, expect, it } from 'vitest'
import { LANGUAGES, localizedPath } from './LanguageSwitcher'

describe('localizedPath', () => {
  it('swaps only the leading locale', () => {
    expect(localizedPath('/fr/analytics/genes/BRCA1', 'fr', 'en')).toBe('/en/analytics/genes/BRCA1')
    expect(localizedPath('/fr', 'fr', 'en')).toBe('/en')
    expect(localizedPath('/en/fr-guide', 'en', 'fr')).toBe('/fr/fr-guide')
  })

  it('leaves a path without that locale untouched', () => {
    expect(localizedPath('/french/page', 'fr', 'en')).toBe('/french/page')
  })
})

describe('LANGUAGES', () => {
  it('offers French and English, each named in itself', () => {
    expect(LANGUAGES.map((language) => [language.code, language.name])).toEqual([
      ['fr', 'Français'],
      ['en', 'English'],
    ])
  })
})
