import type { AnswerSource, AssistantMessage, Conversation, UserMessage } from '@/shared/api/contracts'

/** One question and the answer stored right after it (none when the call failed). */
export type Exchange = { question: UserMessage; answer: AssistantMessage | null }

/** Pairs each question with the assistant message that follows it, in conversation order. */
export function exchanges(conversation: Conversation): Exchange[] {
  const result: Exchange[] = []
  for (const message of conversation.messages) {
    if (message.role === 'user') result.push({ question: message, answer: null })
    else if (result.length > 0 && result[result.length - 1].answer === null) result[result.length - 1].answer = message
  }
  return result
}

/** Stable English headers: the file is read by Excel, R or pandas whatever the interface language. */
export const CSV_COLUMNS = [
  'question_number',
  'question',
  'asked_at',
  'answer_status',
  'source_rank',
  'source_doc_id',
  'gene',
  'variant',
  'protein',
  'clinical_significance',
  'clinical_significance_fr',
  'review_status',
  'stars',
  'clinvar_variation_id',
  'clinvar_url',
  'refseq_url',
  'clinvar_archive',
  'previous_significance_fr',
] as const

type CsvRow = Record<(typeof CSV_COLUMNS)[number], string | number | null>

/** One row per cited source; a question without source still gets a row, so no question is lost. */
export function sourceRows(conversation: Conversation): CsvRow[] {
  return exchanges(conversation).flatMap(({ question, answer }, index) => {
    const base = {
      question_number: index + 1,
      question: question.content,
      asked_at: question.createdAt,
      answer_status: answer?.status ?? 'no_answer',
    }
    const sources: (AnswerSource | null)[] = answer?.sources.length ? answer.sources : [null]
    return sources.map((source) => ({
      ...base,
      source_rank: source?.rank ?? null,
      source_doc_id: source?.docId ?? null,
      gene: source?.gene ?? null,
      variant: source?.variant ?? null,
      protein: source?.protein ?? null,
      clinical_significance: source?.significance ?? null,
      clinical_significance_fr: source?.significanceFr ?? null,
      review_status: source?.reviewStatus ?? null,
      stars: source?.stars ?? null,
      clinvar_variation_id: source?.clinvarVariationId ?? null,
      clinvar_url: source?.clinvarUrl ?? null,
      refseq_url: source?.refseqUrl ?? null,
      clinvar_archive: source?.archive ?? null,
      previous_significance_fr: source?.previousSignificanceFr ?? null,
    }))
  })
}

// A cell starting with one of these is run as a formula by spreadsheets (CSV injection, OWASP).
const FORMULA_START = /^[=+\-@\t\r]/

/** RFC 4180 quoting, plus a leading apostrophe on formula-like text typed by a user. */
export function csvCell(value: string | number | null, separator: string): string {
  if (value === null) return ''
  let text = String(value)
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`
  return /["\r\n]/.test(text) || text.includes(separator) ? `"${text.replaceAll('"', '""')}"` : text
}

/**
 * French Excel splits on ';', English on ','. The BOM makes Excel read UTF-8 (accents, Greek letters);
 * R and pandas skip it.
 */
export function toCsv(rows: CsvRow[], separator: ',' | ';'): string {
  const lines = [CSV_COLUMNS.join(separator), ...rows.map((row) => CSV_COLUMNS.map((c) => csvCell(row[c], separator)).join(separator))]
  return `﻿${lines.join('\r\n')}\r\n`
}

const SLUG_MAX_LENGTH = 50

/** `genomica-<title>-<date>.<ext>`, ASCII only so every system accepts the name. */
export function reportFileName(title: string, date: Date, extension: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-$/, '')
  return `genomica-${slug || 'conversation'}-${date.toISOString().slice(0, 10)}.${extension}`
}
