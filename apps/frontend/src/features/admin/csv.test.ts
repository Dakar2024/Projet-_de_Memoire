import { describe, expect, it } from 'vitest'
import { csvCell, toCsv } from './csv'

describe('csvCell', () => {
  it('quotes every cell and doubles inner quotes', () => {
    expect(csvCell('CHU "Fann", Dakar')).toBe('"CHU ""Fann"", Dakar"')
    expect(csvCell(null)).toBe('""')
    expect(csvCell(12)).toBe('"12"')
  })

  it('neutralises cells a spreadsheet would run as a formula', () => {
    for (const value of ['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)']) {
      expect(csvCell(value).startsWith(`"'`)).toBe(true)
    }
  })
})

describe('toCsv', () => {
  it('starts with a byte order mark and separates rows with CRLF', () => {
    const csv = toCsv(['Nom'], [['Awa'], ['Ibou']])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.slice(1).split('\r\n')).toEqual(['"Nom"', '"Awa"', '"Ibou"'])
  })
})
