import { describe, expect, it } from 'vitest'
import type { AnswerSource, Conversation } from '@/shared/api/contracts'
import { csvCell, exchanges, reportFileName, sourceRows, toCsv } from './report'

const source = (rank: number, gene: string): AnswerSource => ({
  rank,
  docId: 'clinvar:32700',
  gene,
  variant: 'NM_007294.4:c.68_69del',
  protein: null,
  significance: 'Pathogenic',
  significanceFr: 'Pathogène',
  reviewStatus: 'reviewed by expert panel',
  stars: 3,
  clinvarVariationId: '17662',
  clinvarUrl: 'https://www.ncbi.nlm.nih.gov/clinvar/variation/17662/',
  refseqUrl: null,
  archive: '2026-11',
  previousSignificanceFr: null,
  previousUntil: null,
})

const conversation: Conversation = {
  id: 'c1',
  title: 'BRCA1 c.68_69del',
  updatedAt: '2026-12-07T10:00:00Z',
  panel: null,
  messages: [
    { id: 'q1', role: 'user', content: 'Classification de c.68_69del ?', createdAt: '2026-12-07T09:00:00Z' },
    {
      id: 'a1',
      role: 'assistant',
      content: 'Pathogène',
      createdAt: '2026-12-07T09:00:05Z',
      status: 'answered',
      scopeReason: null,
      history: [],
      sources: [source(1, 'BRCA1'), source(2, 'BRCA1')],
      disclaimer: 'Aide à la recherche.',
      model: 'openai/gpt-oss-120b',
    },
    { id: 'q2', role: 'user', content: '=HYPERLINK("x")', createdAt: '2026-12-07T09:01:00Z' },
  ],
}

describe('exchanges', () => {
  it('pairs each question with its answer and keeps a failed question', () => {
    const result = exchanges(conversation)
    expect(result.map((e) => [e.question.id, e.answer?.id ?? null])).toEqual([
      ['q1', 'a1'],
      ['q2', null],
    ])
  })
})

describe('sourceRows', () => {
  it('writes one row per source and one row for a question without answer', () => {
    const rows = sourceRows(conversation)
    expect(rows).toHaveLength(3)
    expect(rows[1]).toMatchObject({ question_number: 1, source_rank: 2, source_doc_id: 'clinvar:32700', clinvar_variation_id: '17662' })
    expect(rows[2]).toMatchObject({ question_number: 2, answer_status: 'no_answer', source_rank: null, source_doc_id: null })
  })
})

describe('csvCell', () => {
  it('quotes separators, quotes and line breaks', () => {
    expect(csvCell('a;b', ';')).toBe('"a;b"')
    expect(csvCell('dit "oui"', ',')).toBe('"dit ""oui"""')
    expect(csvCell('l1\nl2', ',')).toBe('"l1\nl2"')
    expect(csvCell(null, ',')).toBe('')
    expect(csvCell(3, ',')).toBe('3')
  })

  it('neutralises text a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("x")', ',')).toBe('"\'=HYPERLINK(""x"")"')
    expect(csvCell('-1', ';')).toBe("'-1")
  })
})

describe('toCsv', () => {
  it('starts with a BOM and the header, and ends lines with CRLF', () => {
    const csv = toCsv(sourceRows(conversation), ';')
    expect(csv.startsWith('﻿question_number;question;')).toBe(true)
    expect(csv.split('\r\n')).toHaveLength(5)
  })
})

describe('reportFileName', () => {
  it('builds an ASCII name from the title and the date', () => {
    expect(reportFileName('Variants BRCA1 : pathogénicité', new Date('2026-12-07T10:00:00Z'), 'csv')).toBe(
      'genomica-variants-brca1-pathogenicite-2026-12-07.csv',
    )
    expect(reportFileName('???', new Date('2026-12-07T10:00:00Z'), 'pdf')).toBe('genomica-conversation-2026-12-07.pdf')
  })
})
