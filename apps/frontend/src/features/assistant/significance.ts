import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'

/**
 * Maps a ClinVar significance label to one of the clinical color tones (`--sig-*`).
 * Composite labels keep their first, strongest term ("Pathogenic/Likely pathogenic" → p);
 * anything ClinVar marks as conflicting wins over the rest, since it must never look settled.
 */
export type SignificanceTone = 'p' | 'lp' | 'vus' | 'lb' | 'b' | 'conf' | 'other'

export type SignificanceClass = 'P' | 'LP' | 'VUS' | 'LB' | 'B' | 'conflicting' | 'other'

export const SIGNIFICANCE_CLASS_ORDER: readonly SignificanceClass[] = [
  'P',
  'LP',
  'VUS',
  'LB',
  'B',
  'conflicting',
  'other',
] as const

export type SignificanceMeta = {
  tone: SignificanceTone
  colorVar: string
  textColorVar: string
  shortLabel: string
  label: MessageDescriptor
}

export const SIGNIFICANCE_META: Record<SignificanceClass, SignificanceMeta> = {
  P: {
    tone: 'p',
    colorVar: 'var(--sig-p)',
    textColorVar: 'var(--sig-p-text)',
    shortLabel: 'P',
    label: msg`Pathogène`,
  },
  LP: {
    tone: 'lp',
    colorVar: 'var(--sig-lp)',
    textColorVar: 'var(--sig-lp)',
    shortLabel: 'LP',
    label: msg`Probablement pathogène`,
  },
  VUS: {
    tone: 'vus',
    colorVar: 'var(--sig-vus)',
    textColorVar: 'var(--muted-foreground)',
    shortLabel: 'VUS',
    label: msg`Signification incertaine`,
  },
  LB: {
    tone: 'lb',
    colorVar: 'var(--sig-lb)',
    textColorVar: 'var(--sig-lb-text)',
    shortLabel: 'LB',
    label: msg`Probablement bénin`,
  },
  B: {
    tone: 'b',
    colorVar: 'var(--sig-b)',
    textColorVar: 'var(--sig-lb-text)',
    shortLabel: 'B',
    label: msg`Bénin`,
  },
  conflicting: {
    tone: 'conf',
    colorVar: 'var(--sig-conf)',
    textColorVar: 'var(--sig-conf)',
    shortLabel: 'Conf.',
    label: msg`Conflictuel`,
  },
  other: {
    tone: 'other',
    colorVar: 'var(--faint)',
    textColorVar: 'var(--muted-foreground)',
    shortLabel: 'Autre',
    label: msg`Autre`,
  },
}

const PREFIXES: [string, SignificanceTone][] = [
  ['likely pathogenic', 'lp'],
  ['pathogenic', 'p'],
  ['uncertain significance', 'vus'],
  ['likely benign', 'lb'],
  ['benign', 'b'],
]

export function significanceTone(label: string | null): SignificanceTone {
  if (!label) return 'other'
  const value = label.trim().toLowerCase()
  if (value.includes('conflicting')) return 'conf'
  return PREFIXES.find(([prefix]) => value.startsWith(prefix))?.[1] ?? 'other'
}
