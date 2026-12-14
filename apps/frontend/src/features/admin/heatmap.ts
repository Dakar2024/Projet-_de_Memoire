/** Five teal shades of the mock-up, from "no question" (theme-aware empty cell) to "busiest hour". */
export const HEAT_SHADES = ['var(--gx-line-row)', '#b7e3da', '#5fb8a8', '#0f766e', '#0a4f4a'] as const

/** 0 for an empty hour; otherwise 1 to 4, in quarters of the busiest hour of the period. */
export function heatLevel(questions: number, peak: number): number {
  if (questions <= 0 || peak <= 0) return 0
  return Math.min(HEAT_SHADES.length - 1, 1 + Math.floor((questions / peak) * (HEAT_SHADES.length - 1)))
}
