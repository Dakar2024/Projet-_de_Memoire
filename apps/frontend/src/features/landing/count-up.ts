/** Count-up of the stats pill: each figure starts after the previous one, then the archive month flips. */
export const COUNT_STAGGER_MS = 300
export const COUNT_DURATION_MS = 1200
// The month waits for the last figure, plus a short pause so the flip reads as a separate beat.
const MONTH_PAUSE_MS = 150

/** Time at which the month flips from the previous archive to the current one, for `figureCount` figures. */
export function monthFlipAt(figureCount: number): number {
  return (figureCount - 1) * COUNT_STAGGER_MS + COUNT_DURATION_MS + MONTH_PAUSE_MS
}

/** Value of the figure at `index` after `elapsedMs`, eased out; the target itself once its count is over. */
export function countedValue(target: number, index: number, elapsedMs: number): number {
  const progress = Math.min(1, Math.max(0, (elapsedMs - index * COUNT_STAGGER_MS) / COUNT_DURATION_MS))
  return Math.round(target * (1 - (1 - progress) ** 3))
}

/** Month before an archive given as `YYYY-MM`, in the same format. */
export function previousArchive(archive: string): string {
  const [year, month] = archive.split('-').map(Number)
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`
}

/** Short month and year of an archive (`déc. 2026`), read in UTC so no time zone shifts the month. */
export function formatArchive(archive: string, locale: string): string {
  const [year, month] = archive.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  )
}
