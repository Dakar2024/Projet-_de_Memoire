import { Trans, useLingui } from '@lingui/react/macro'
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react'
import { SIGNIFICANCE_CLASS_ORDER, SIGNIFICANCE_META, type SignificanceClass } from '@/features/assistant/significance'
import type { ByClassCounts } from '@/features/analytics/schemas'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { cn } from '@/lib/utils'

export function formatPercent(part: number, total: number, locale: string): string {
  const ratio = total > 0 ? (part / total) * 100 : 0
  return `${new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(ratio)} %`
}

export function AnalyticsBlockCard({
  title,
  description,
  action,
  children,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'flex flex-col gap-5 rounded-2xl border border-border/80 bg-card p-5 shadow-sm sm:p-6',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
          {description && <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  )
}

export function BlockSkeleton({ heightClass = 'h-56', rows = 4 }: { heightClass?: string; rows?: number }) {
  const { t } = useLingui()
  return (
    <div className={cn('flex flex-col justify-center gap-3', heightClass)} aria-busy="true" aria-label={t`Chargement du bloc`}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="h-4 w-20 shrink-0" />
          <Skeleton className="h-6 flex-1 rounded-md" />
          <Skeleton className="h-4 w-14 shrink-0" />
        </div>
      ))}
    </div>
  )
}

export function BlockEmpty({
  message,
  icon,
}: {
  message: React.ReactNode
  icon?: React.ReactNode
}) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-border bg-muted/25 px-4 py-8 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        {icon ?? <Inbox className="size-5" aria-hidden="true" />}
      </span>
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

export function BlockError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-8 text-center"
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertCircle className="size-5" aria-hidden="true" />
      </span>
      <p className="text-sm font-medium text-foreground">
        <Trans>Impossible de charger ces données pour le moment.</Trans>
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry} className="gap-2">
        <RefreshCw className="size-3.5" aria-hidden="true" />
        <Trans>Réessayer</Trans>
      </Button>
    </div>
  )
}

export function SignificanceLegend({
  classes = SIGNIFICANCE_CLASS_ORDER,
}: {
  classes?: readonly SignificanceClass[]
}) {
  const { i18n } = useLingui()
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label={i18n._('Légende des classes ClinVar')}>
      {classes.map((key) => {
        const meta = SIGNIFICANCE_META[key]
        return (
          <li key={key} className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 shrink-0 rounded-xs"
              style={{ backgroundColor: meta.colorVar }}
              aria-hidden="true"
            />
            <span className="font-medium text-foreground">{meta.shortLabel}</span>
            <span>· {i18n._(meta.label)}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function ClassStackedBar({
  byClass,
  total,
  maxTotal,
  ariaLabel,
}: {
  byClass: ByClassCounts
  total: number
  maxTotal?: number
  ariaLabel: string
}) {
  const { i18n } = useLingui()
  const reference = maxTotal && maxTotal > 0 ? maxTotal : total
  const barWidthPct = reference > 0 ? Math.min(100, (total / reference) * 100) : 0

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className="h-5 w-full overflow-hidden rounded-md bg-muted/60"
    >
      <div className="flex h-full overflow-hidden rounded-md" style={{ width: `${barWidthPct}%` }}>
        {SIGNIFICANCE_CLASS_ORDER.map((key) => {
          const count = byClass[key]
          if (count <= 0 || total <= 0) return null
          const widthPct = (count / total) * 100
          const meta = SIGNIFICANCE_META[key]
          return (
            <div
              key={key}
              title={`${meta.shortLabel} (${i18n._(meta.label)}): ${i18n.number(count)} (${formatPercent(count, total, i18n.locale)})`}
              style={{ width: `${widthPct}%`, backgroundColor: meta.colorVar }}
              className="h-full transition-opacity hover:opacity-85"
            />
          )
        })}
      </div>
    </div>
  )
}
