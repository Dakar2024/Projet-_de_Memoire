/**
 * CSV exports of the back office (users, audit journal). Cells that a spreadsheet would run as a formula (=, +, -, @, tab, return)
 * are prefixed with a quote: a name typed by an applicant must never execute on the admin's machine.
 * Source: OWASP, "CSV Injection" (https://owasp.org/www-community/attacks/CSV_Injection).
 */
const FORMULA_START = /^[=+\-@\t\r]/
// Excel opens UTF-8 files with accents correctly only when they start with a byte order mark.
const BOM = '﻿'

export function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value)
  const safe = FORMULA_START.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

export function toCsv(header: string[], rows: Array<Array<string | number | null>>): string {
  return BOM + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}

/** Saves the text as a file through the browser: the export never leaves the admin's machine. */
export function downloadCsv(filename: string, csv: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}
