import { useLingui } from '@lingui/react/macro'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { PanelsResponse } from '@/shared/api/contracts'
import { cn } from '@/lib/utils'
import { countedValue, formatArchive, monthFlipAt, previousArchive } from '../count-up'

// The month shows the latest archive a little after the last figure, then the animation stops.
const MONTH_SETTLE_MS = 600
// Server render and no-JS visitors get the final figures; the browser restarts them from zero before paint.
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Time since the count-up started, or Infinity when it is over or the visitor asked for reduced motion. */
function useCountUpClock(endMs: number): number {
  const [elapsed, setElapsed] = useState(Number.POSITIVE_INFINITY)

  useBrowserLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = now - start
      setElapsed(t < endMs ? t : Number.POSITIVE_INFINITY)
      if (t < endMs) frame = requestAnimationFrame(tick)
    }
    setElapsed(0)
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [endMs])

  return elapsed
}

/** Floating pill of live figures: they count up from zero, then the archive month flips to the current one. */
export function StatsBand({ data }: { data: PanelsResponse }) {
  const { t, i18n } = useLingui()
  const geneCount = data.panels.reduce((n, p) => n + p.genes.length, 0)
  const figures = [
    { target: data.variantCount, label: t`variants ClinVar` },
    { target: geneCount, label: t`gènes cliniques` },
    { target: data.diseaseCount, label: t`maladies` },
    { target: data.phenotypeCount, label: t`phénotypes HPO` },
  ]
  const flipAt = monthFlipAt(figures.length)
  const elapsed = useCountUpClock(flipAt + MONTH_SETTLE_MS)
  const flipped = elapsed >= flipAt
  const month = formatArchive(flipped ? data.archive : previousArchive(data.archive), i18n.locale)

  return (
    <section id="donnees" className="scroll-mt-28 px-6 pt-2">
      <dl className="mx-auto grid max-w-[1100px] grid-cols-2 items-center gap-y-5 rounded-[28px] border border-border bg-card px-3 py-5 shadow-elevated sm:grid-cols-3 lg:grid-cols-5 lg:rounded-full lg:py-[22px]">
        {figures.map((figure, i) => (
          <div key={figure.label} className="flex flex-col-reverse items-center gap-1 text-center lg:border-l lg:border-border lg:first:border-l-0">
            <dt className="text-[13px] text-muted-foreground">{figure.label}</dt>
            <dd className="text-[28px] font-semibold tabular-nums tracking-[-0.03em] text-primary">
              {i18n.number(countedValue(figure.target, i, elapsed))}
            </dd>
          </div>
        ))}
        <div className="col-span-2 flex flex-col-reverse items-center gap-1 text-center sm:col-span-1 lg:border-l lg:border-border">
          <dt className="text-[13px] text-muted-foreground">{t`dernière archive`}</dt>
          {/* Keyed on the shown month so the flip animation plays when it changes. */}
          <dd
            key={month}
            className={cn('text-[28px] font-semibold tracking-[-0.03em] text-primary', flipped && elapsed !== Number.POSITIVE_INFINITY && 'month-flip')}
          >
            {month}
          </dd>
        </div>
      </dl>
    </section>
  )
}
