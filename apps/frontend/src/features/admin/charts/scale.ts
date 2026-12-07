/** Pure helpers behind the admin charts: axis scale, pointer snapping and weekly folding. */

/** Past three months a daily series is folded into weekly totals: thinner than 3px a bar or a step is unreadable. */
export const WEEKLY_THRESHOLD = 92
const DAYS_PER_WEEK = 7
const TICK_COUNT = 4

export type DailyRow = { date: string; values: Record<string, number> }

/** Smallest 1, 2 or 5 × 10ⁿ that holds `max` and splits into TICK_COUNT whole steps. */
export function niceMax(max: number): number {
  if (max <= TICK_COUNT) return TICK_COUNT
  const rawStep = max / TICK_COUNT
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep) ?? 10 * magnitude
  return step * TICK_COUNT
}

/** Axis values from 0 to niceMax(max), evenly spaced. */
export function ticks(max: number): number[] {
  const top = niceMax(max)
  return Array.from({ length: TICK_COUNT + 1 }, (_, i) => (top / TICK_COUNT) * i)
}

/** Index of the data position closest to `x`, for `count` positions spread over `width`. */
export function nearestIndex(x: number, width: number, count: number): number {
  if (count <= 1 || width <= 0) return 0
  const index = Math.round((x / width) * (count - 1))
  return Math.min(count - 1, Math.max(0, index))
}

/** Index of the bar under `x`, for `count` equal-width bars spread over `width`. */
export function barIndex(x: number, width: number, count: number): number {
  if (count <= 1 || width <= 0) return 0
  return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)))
}

/** Daily rows as they are, or summed by week (dated by the week's last day) past WEEKLY_THRESHOLD days. */
export function foldRows(rows: DailyRow[]): { rows: DailyRow[]; weekly: boolean } {
  if (rows.length <= WEEKLY_THRESHOLD) return { rows, weekly: false }
  const folded: DailyRow[] = []
  // Weeks end on the most recent day, so the current week is complete on screen and only the oldest is partial.
  for (let end = rows.length; end > 0; end -= DAYS_PER_WEEK) {
    const week = rows.slice(Math.max(0, end - DAYS_PER_WEEK), end)
    const values: Record<string, number> = {}
    for (const row of week) {
      for (const [key, value] of Object.entries(row.values)) values[key] = (values[key] ?? 0) + value
    }
    folded.unshift({ date: week[week.length - 1].date, values })
  }
  return { rows: folded, weekly: true }
}

/** Each value as a share of their sum (0 to 1); all zeros when the sum is zero. */
export function shares(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0)
  return values.map((value) => (total > 0 ? value / total : 0))
}
