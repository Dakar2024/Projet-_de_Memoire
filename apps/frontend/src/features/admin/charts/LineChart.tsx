import { useLingui } from '@lingui/react/macro'
import { useRef, type PointerEvent, type ReactNode } from 'react'
import { Axes } from './Axes'
import {
  CHART_HEIGHT,
  ChartCard,
  ChartTooltip,
  DataTable,
  Legend,
  MARGIN,
  formatDay,
  useChartCursor,
  useElementWidth,
  type ChartRow,
  type ChartSeries,
} from './ChartFrame'
import { nearestIndex, ticks } from './scale'

/** Room on the right for the series names written at the end of each line. */
const END_LABEL_WIDTH = 84
/** Minimum vertical gap between two end labels, so close lines keep readable names. */
const END_LABEL_GAP = 14

/**
 * Several counts over time on one shared axis (never two scales). A crosshair snaps to the nearest day
 * and lists every series; arrow keys do the same from the keyboard.
 */
export function LineChart({
  title,
  series,
  rows,
  weekly,
  dimmed,
  note,
}: {
  title: ReactNode
  series: ChartSeries[]
  rows: ChartRow[]
  weekly: boolean
  dimmed?: boolean
  note?: ReactNode
}) {
  const { t, i18n } = useLingui()
  const [container, width] = useElementWidth<HTMLDivElement>()
  const svg = useRef<SVGSVGElement>(null)
  const cursor = useChartCursor(rows.length)

  const right = MARGIN.right + (series.length > 1 ? END_LABEL_WIDTH : 0)
  const innerWidth = Math.max(0, width - MARGIN.left - right)
  const innerHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom
  const yTicks = ticks(Math.max(0, ...rows.flatMap((row) => series.map((s) => row.values[s.key] ?? 0))))
  const top = yTicks[yTicks.length - 1]
  const x = (index: number) => MARGIN.left + (rows.length === 1 ? innerWidth / 2 : (index * innerWidth) / (rows.length - 1))
  const y = (value: number) => MARGIN.top + innerHeight - (value / top) * innerHeight

  function onPointerMove(event: PointerEvent<SVGRectElement>) {
    const box = svg.current?.getBoundingClientRect()
    if (box) cursor.setIndex(nearestIndex(event.clientX - box.left - MARGIN.left, innerWidth, rows.length))
  }

  const endLabels = spreadEndLabels(series.map((s) => ({ key: s.key, label: s.label, y: y(rows.at(-1)?.values[s.key] ?? 0) })))
  const active = cursor.index === null ? null : rows[cursor.index]

  return (
    <ChartCard title={title} legend={<Legend series={series} shape="line" />} note={note} dimmed={dimmed}>
      <div ref={container} className="relative" style={{ height: CHART_HEIGHT }}>
        {width > 0 && (
          <svg
            ref={svg}
            width={width}
            height={CHART_HEIGHT}
            tabIndex={0}
            role="img"
            aria-label={t`${series.map((s) => s.label).join(', ')} par jour. Flèches gauche et droite pour parcourir les valeurs.`}
            onKeyDown={cursor.onKeyDown}
            onFocus={cursor.onFocus}
            onBlur={cursor.clear}
            className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Axes width={width - right + MARGIN.right} yTicks={yTicks} y={y} dates={rows.map((r) => r.date)} x={x} weekly={weekly} />
            {series.map((s) => (
              <path
                key={s.key}
                d={rows.map((row, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(row.values[s.key] ?? 0)}`).join('')}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {series.length > 1 &&
              endLabels.map((label) => (
                <text key={label.key} x={width - right + 8} y={label.y} dy="0.32em" className="text-[11px]" fill="var(--muted-foreground)">
                  {label.label}
                </text>
              ))}
            {active && cursor.index !== null && (
              <g aria-hidden="true">
                <line x1={x(cursor.index)} x2={x(cursor.index)} y1={MARGIN.top} y2={MARGIN.top + innerHeight} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
                {series.map((s) => (
                  <circle key={s.key} cx={x(cursor.index!)} cy={y(active.values[s.key] ?? 0)} r={4} fill={s.color} stroke="var(--card)" strokeWidth={2} />
                ))}
              </g>
            )}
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
              x={x(cursor.index)}
              width={width}
              title={formatDay(active.date, i18n.locale, weekly)}
              items={series.map((s) => ({ key: s.key, label: s.label, color: s.color, value: i18n.number(active.values[s.key] ?? 0) }))}
            />
          </div>
        )}
      </div>
      <DataTable series={series} rows={rows} weekly={weekly} />
    </ChartCard>
  )
}

/** Pushes end labels apart from top to bottom when two lines finish at nearly the same value. */
function spreadEndLabels<T extends { y: number }>(labels: T[]): T[] {
  const sorted = [...labels].sort((a, b) => a.y - b.y)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].y - sorted[i - 1].y < END_LABEL_GAP) sorted[i] = { ...sorted[i], y: sorted[i - 1].y + END_LABEL_GAP }
  }
  return sorted
}
