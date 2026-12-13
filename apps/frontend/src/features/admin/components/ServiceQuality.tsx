import type { ReactNode } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useSuspenseQuery } from '@tanstack/react-query'
import { ArrowRight, CircleCheck, CircleMinus, OctagonAlert, TriangleAlert } from 'lucide-react'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { cn } from '@/lib/utils'
import { adminAnalyticsQuery, type PeriodDays } from '../hooks'
import { serviceLevel, type ServiceLevel } from '../quality'

const LEVEL_STYLE: Record<ServiceLevel, { icon: typeof CircleCheck; className: string }> = {
  idle: { icon: CircleMinus, className: 'text-muted-foreground' },
  healthy: { icon: CircleCheck, className: 'text-success' },
  watch: { icon: TriangleAlert, className: 'text-warning' },
  degraded: { icon: OctagonAlert, className: 'text-destructive' },
}

/** Success rate and response time of the assistant over the period: state shown with icon and words, never color alone. */
export function ServiceQuality({ days }: { days: PeriodDays }) {
  const { i18n } = useLingui()
  const { data } = useSuspenseQuery(adminAnalyticsQuery(days))
  const level = serviceLevel(data.requests, data.successRate)
  const { icon: Icon, className } = LEVEL_STYLE[level]
  const errors = data.byDay.reduce((sum, day) => sum + day.errors, 0)
  const labels: Record<ServiceLevel, ReactNode> = {
    idle: <Trans>Aucune question sur la période</Trans>,
    healthy: <Trans>Service normal</Trans>,
    watch: <Trans>Erreurs à surveiller</Trans>,
    degraded: <Trans>Service dégradé</Trans>,
  }

  return (
    <section
      aria-labelledby="service-quality-title"
      className="flex min-w-0 flex-col gap-4 rounded-[22px] border border-border/80 bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="service-quality-title" className="text-[15px] font-semibold tracking-tight">
          <Trans>Qualité du service de l’assistant</Trans>
        </h2>
        <p className={cn('inline-flex items-center gap-1.5 text-sm font-medium', className)}>
          <Icon className="size-4" aria-hidden="true" />
          {labels[level]}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-xs text-muted-foreground"><Trans>Taux de réussite</Trans></dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">
            {data.requests === 0 ? '—' : i18n.number(data.successRate, { style: 'percent', maximumFractionDigits: 1 })}
          </dd>
          <dd className="mt-0.5 text-xs text-faint">
            <Trans>{i18n.number(errors)} en erreur sur {i18n.number(data.requests)}</Trans>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground"><Trans>Temps de réponse moyen</Trans></dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">
            {data.averageLatencyMs === null
              ? '—'
              : i18n.number(data.averageLatencyMs / 1000, { style: 'unit', unit: 'second', maximumFractionDigits: 1 })}
          </dd>
        </div>
      </dl>

      <LocalizedLink to="/admin/analytics" className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
        <Trans>Détail par jour et par modèle</Trans>
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </LocalizedLink>
    </section>
  )
}
