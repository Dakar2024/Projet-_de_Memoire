/** Geometry of the mock-up's line chart, kept apart from React so it can be tested. */
export const CHART = { width: 720, left: 40, right: 712, top: 10, bottom: 200 } as const

const PLOT_WIDTH = CHART.right - CHART.left
const PLOT_HEIGHT = CHART.bottom - CHART.top
// Head room above the highest point, as in the mock-up.
const HEADROOM = 1.15
// Grid lines at each third: a scale top divisible by 3 keeps every label a whole number of people.
export const GRID_LINES = 3

export type ChartGeometry = {
  points: Array<{ x: number; y: number }>
  line: string
  area: string
  grid: Array<{ y: number; label: number }>
  /** Width of the invisible hover band around each point. */
  step: number
}

/** Top of a count axis: head room above the peak, rounded up so each third is a whole number (at least 3). */
export function scaleTop(peak: number): number {
  return Math.max(GRID_LINES, Math.ceil((Math.max(0, peak) * HEADROOM) / GRID_LINES) * GRID_LINES)
}

/** Points, SVG paths and grid for a count series; an empty or flat-zero series still draws a baseline. */
export function chartGeometry(values: number[]): ChartGeometry {
  const max = scaleTop(Math.max(0, ...values))
  const step = values.length > 1 ? PLOT_WIDTH / (values.length - 1) : PLOT_WIDTH
  const points = values.map((value, index) => ({
    x: values.length > 1 ? CHART.left + index * step : CHART.left + PLOT_WIDTH / 2,
    y: CHART.bottom - (value / max) * PLOT_HEIGHT,
  }))
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const last = points.at(-1)
  const area = last ? `${line} L${last.x.toFixed(1)} ${CHART.bottom} L${points[0].x.toFixed(1)} ${CHART.bottom} Z` : ''
  return {
    points,
    line,
    area,
    grid: Array.from({ length: GRID_LINES + 1 }, (_, line) => ({
      y: CHART.bottom - (line / GRID_LINES) * PLOT_HEIGHT,
      label: (line / GRID_LINES) * max,
    })),
    step,
  }
}
