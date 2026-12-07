import { useLingui } from '@lingui/react/macro'
import { CHART_HEIGHT, MARGIN, formatDay } from './ChartFrame'

/** Recessive grid, value axis on the left and three date labels (first, middle, last) below. */
export function Axes({
  width,
  yTicks,
  y,
  dates,
  x,
  weekly,
}: {
  width: number
  yTicks: number[]
  y: (value: number) => number
  dates: string[]
  x: (index: number) => number
  weekly: boolean
}) {
  const { i18n } = useLingui()
  const labelled = [...new Set([0, Math.floor((dates.length - 1) / 2), dates.length - 1])]
  return (
    <g aria-hidden="true" className="text-[11px]" fill="var(--muted-foreground)">
      {yTicks.map((tick) => (
        <g key={tick}>
          <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" />
          <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="tabular-nums">
            {i18n.number(tick)}
          </text>
        </g>
      ))}
      {labelled.map((index, position) => (
        <text
          key={index}
          x={x(index)}
          y={CHART_HEIGHT - 8}
          textAnchor={labelled.length === 1 ? 'middle' : position === 0 ? 'start' : position === labelled.length - 1 ? 'end' : 'middle'}
        >
          {formatDay(dates[index], i18n.locale, weekly)}
        </text>
      ))}
    </g>
  )
}
