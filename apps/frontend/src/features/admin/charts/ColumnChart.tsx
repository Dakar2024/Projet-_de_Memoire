import { useLingui } from '@lingui/react/macro'
import { useRef, type PointerEvent, type ReactNode } from 'react'
import { Axes } from './Axes'
import {
  CHART_HEIGHT,
  ChartCard,
  ChartTooltip,
  DataTable,
  MARGIN,
  formatDay,
  useChartCursor,
  useElementWidth,
  type ChartRow,
  type ChartSeries,
} from './ChartFrame'
import { barIndex, ticks } from './scale'

/** Surface gap between neighbouring bars, so they read as separate days. */
const BAR_GAP = 2
const BAR_RADIUS = 4

/** One count per day as columns; the column under the pointer (or keyboard cursor) carries its value. */
export function ColumnChart({
  title,
  series,
  rows,
  weekly,
  dimmed,
  note,
}: {
  title: ReactNode
  series: ChartSeries
  rows: ChartRow[]
  weekly: boolean
  dimmed?: boolean
  note?: ReactNode
}) {
  const { t, i18n } = useLingui()
  const [container, width] = useElementWidth<HTMLDivElement>()
  const svg = useRef<SVGSVGElement>(null)
  const cursor = useChartCursor(rows.length)

  const innerWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const innerHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom
  const yTicks = ticks(Math.max(0, ...rows.map((row) => row.values[series.key] ?? 0)))
  const top = yTicks[yTicks.length - 1]
  const slot = rows.length > 0 ? innerWidth / rows.length : 0
  const barWidth = Math.max(1, slot - BAR_GAP)
  const center = (index: number) => MARGIN.left + slot * (index + 0.5)
  const y = (value: number) => MARGIN.top + innerHeight - (value / top) * innerHeight

  function onPointerMove(event: PointerEvent<SVGRectElement>) {
    const box = svg.current?.getBoundingClientRect()
    if (box) cursor.setIndex(barIndex(event.clientX - box.left - MARGIN.left, innerWidth, rows.length))
  }

  const active = cursor.index === null ? null : rows[cursor.index]

  return (
    <ChartCard title={title} note={note} dimmed={dimmed}>
      <div ref={container} className="relative" style={{ height: CHART_HEIGHT }}>
        {width > 0 && (
          <svg
            ref={svg}
            width={width}
            height={CHART_HEIGHT}
            tabIndex={0}
            role="img"
            aria-label={t`${series.label} par jour. Flèches gauche et droite pour parcourir les valeurs.`}
            onKeyDown={cursor.onKeyDown}
            onFocus={cursor.onFocus}
            onBlur={cursor.clear}
            className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Axes width={width} yTicks={yTicks} y={y} dates={rows.map((r) => r.date)} x={center} weekly={weekly} />
            {rows.map((row, index) => {
              const value = row.values[series.key] ?? 0
              if (value === 0) return null
              const height = MARGIN.top + innerHeight - y(value)
              return (
                <path
                  key={row.date}
                  d={roundedTopBar(center(index) - barWidth / 2, y(value), barWidth, height, BAR_RADIUS)}
                  fill={series.color}
                  opacity={cursor.index === null || cursor.index === index ? 1 : 0.45}
                />
              )
            })}
            <rect
              x={MARGIN.left}
              y={MARGIN.top}
              width={innerWidth}
              height={innerHeight}
              fill="transparent"
              onPointerMove={onPointerMove}
              onPointerLeave={cursor.clear}
            />
          </svg>
        )}
        {active && cursor.index !== null && (
          <div aria-live="polite">
            <ChartTooltip
              x={center(cursor.index)}
              width={width}
              title={formatDay(active.date, i18n.locale, weekly)}
              items={[{ key: series.key, label: series.label, color: series.color, value: i18n.number(active.values[series.key] ?? 0) }]}
            />
          </div>
        )}
      </div>
      <DataTable series={[series]} rows={rows} weekly={weekly} />
    </ChartCard>
  )
}

/** A bar anchored on the baseline with only its top corners rounded. */
function roundedTopBar(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height)
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`
}
