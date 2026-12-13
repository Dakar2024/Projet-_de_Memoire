import { Trans, useLingui } from '@lingui/react/macro'
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Shared pieces of the admin charts: frame, legend, tooltip, keyboard cursor and the table view. */

export const CHART_HEIGHT = 220
export const MARGIN = { top: 12, right: 16, bottom: 28, left: 44 }

/** Fixed chart hues, validated together for color vision deficiencies in light and dark mode (styles.css). */
export type ChartSeries = { key: string; label: string; color: 'var(--chart-1)' | 'var(--chart-2)' }

export type ChartRow = { date: string; values: Record<string, number> }

/** Width of the element, measured after mount: the SVG is drawn in real pixels so text never stretches. */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** Hovered or focused data position; the arrow keys move it so the chart works without a pointer. */
export function useChartCursor(count: number) {
  const [index, setIndex] = useState<number | null>(null)
  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      const moves: Record<string, (current: number) => number> = {
        ArrowLeft: (current) => current - 1,
        ArrowRight: (current) => current + 1,
        Home: () => 0,
        End: () => count - 1,
      }
      const move = moves[event.key]
      if (!move) return
      event.preventDefault()
      setIndex((current) => Math.min(count - 1, Math.max(0, move(current ?? count - 1))))
    },
    [count],
  )
  return {
    index,
    setIndex,
    onKeyDown,
    onFocus: () => setIndex((current) => current ?? count - 1),
    clear: () => setIndex(null),
  }
}

/** Dates arrive as YYYY-MM-DD: read in UTC, or a negative offset would show the previous day. */
export function formatDay(date: string, locale: string, weekly = false): string {
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
  return weekly ? `≤ ${day}` : day
}

export function ChartCard({
  title,
  legend,
  note,
  dimmed = false,
  children,
}: {
  title: ReactNode
  legend?: ReactNode
  note?: ReactNode
  dimmed?: boolean
  children: ReactNode
}) {
  return (
    <figure
      className={cn(
        'flex min-w-0 flex-col gap-4 rounded-[22px] border border-border/80 bg-card p-5 shadow-sm transition-opacity sm:p-6',
        dimmed && 'opacity-60',
      )}
    >
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <span className="text-[15px] font-semibold tracking-tight">{title}</span>
        {legend}
      </figcaption>
      {children}
      {note && <p className="text-xs text-faint">{note}</p>}
    </figure>
  )
}

/** Legend keys mirror the mark: a short stroke for lines, a block for bars. */
export function Legend({ series, shape }: { series: ChartSeries[]; shape: 'line' | 'rect' }) {
  return (
    <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {series.map((item) => (
        <li key={item.key} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={shape === 'line' ? 'h-0.5 w-3.5 rounded-full' : 'size-2.5 rounded-[3px]'}
            style={{ background: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

export type TooltipItem = { key: string; label: string; value: string; color: string }

/** Value first, series name second; flips to the left of the cursor past the middle so it never overflows. */
export function ChartTooltip({ x, width, title, items }: { x: number; width: number; title: string; items: TooltipItem[] }) {
  const onRight = x < width / 2
  return (
    <div
      className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-xl border border-border bg-popover px-3 py-2.5 text-xs shadow-elevated"
      style={onRight ? { left: x + 12 } : { right: width - x + 12 }}
    >
      <p className="mb-1.5 text-muted-foreground">{title}</p>
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-2">
            <span aria-hidden="true" className="h-0.5 w-3 rounded-full" style={{ background: item.color }} />
            <span className="font-semibold tabular-nums text-foreground">{item.value}</span>
            <span className="text-muted-foreground">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Every plotted value, reachable without hovering (screen readers, keyboard, copy). */
export function DataTable({ series, rows, weekly }: { series: ChartSeries[]; rows: ChartRow[]; weekly: boolean }) {
  const { i18n } = useLingui()
  return (
    <details className="group text-xs">
      <summary className="inline-flex min-h-8 cursor-pointer items-center rounded-md text-muted-foreground hover:text-foreground">
        <Trans>Voir les données</Trans>
      </summary>
      <div className="mt-2 max-h-60 overflow-y-auto rounded-xl border border-border">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                {weekly ? <Trans>Semaine se terminant le</Trans> : <Trans>Jour</Trans>}
              </th>
              {series.map((item) => (
                <th key={item.key} scope="col" className="px-3 py-2 text-right font-medium">
                  {item.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.date}>
                <th scope="row" className="px-3 py-1.5 font-normal">
                  {formatDay(row.date, i18n.locale)}
                </th>
                {series.map((item) => (
                  <td key={item.key} className="px-3 py-1.5 text-right tabular-nums">
                    {i18n.number(row.values[item.key] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
