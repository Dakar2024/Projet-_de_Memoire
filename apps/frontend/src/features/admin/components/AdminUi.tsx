import { Trans, useLingui } from '@lingui/react/macro'
import { useState } from 'react'
import type { AccountStatus, AdminUserStatus } from '@/shared/api/contracts'
import { cn } from '@/lib/utils'
import type { PeriodDays } from '../hooks'

export function AdminPageHeading({
  title,
  description,
  action,
  eyebrow,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  eyebrow?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-[-0.045em] sm:text-[2.125rem]">{title}</h1>
        {description && <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">{description}</p>}
      </div>
      {action && <div className="shrink-0 sm:pb-0.5">{action}</div>}
    </div>
  )
}

export function PeriodSelect({ value, onChange, statusFilter = false }: { value: PeriodDays; onChange: (value: PeriodDays) => void; statusFilter?: boolean }) {
  const { t } = useLingui()
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className="sr-only">{t`Période`}</span>
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value) as PeriodDays)}
        className="min-h-11 rounded-xl border border-input bg-card px-3.5 text-sm font-medium text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
      >
        {statusFilter ? (
          <>
            <option value={1}>{t`Actif maintenant`}</option>
            <option value={7}>{t`Actifs · 7 jours`}</option>
            <option value={30}>{t`Actifs · 30 jours`}</option>
            <option value={90}>{t`Actifs · 90 jours`}</option>
          </>
        ) : (
          <>
            <option value={1}>{t`Aujourd'hui`}</option>
            <option value={7}>{t`7 derniers jours`}</option>
            <option value={30}>{t`30 derniers jours`}</option>
            <option value={90}>{t`90 derniers jours`}</option>
          </>
        )}
      </select>
    </label>
  )
}

export function MetricCard({
  label,
  value,
  detail,
  tone = 'default',
  icon,
  onClick,
}: {
  label: React.ReactNode
  value: string | number
  detail?: React.ReactNode
  tone?: 'default' | 'warning' | 'danger'
  icon?: React.ReactNode
  onClick?: () => void
}) {
  return (
    <div
      className={cn(
        'group flex min-h-36 flex-col justify-between rounded-[22px] border border-border/80 bg-card p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-elevated',
        onClick && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
      )}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick() } } : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium leading-5 text-muted-foreground">{label}</p>
        {icon && (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-5">
        <p
          className={cn(
            'text-[2rem] font-semibold tabular-nums tracking-[-0.045em]',
            tone === 'warning' && 'text-warning',
            tone === 'danger' && 'text-destructive',
          )}
        >
          {value}
        </p>
        {detail && <p className="mt-1.5 text-xs leading-relaxed text-faint">{detail}</p>}
      </div>
    </div>
  )
}

export type ChartPoint = {
  date: string
  primary: number
  secondary?: number
}

export function TrendChart({
  title,
  points,
  primaryLabel,
  secondaryLabel,
}: {
  title: React.ReactNode
  points: ChartPoint[]
  primaryLabel: string
  secondaryLabel?: string
}) {
  const { i18n, t } = useLingui()
  const visible = compactPoints(points)
  const [selectedPoint, setSelectedPoint] = useState<ChartPoint | null>(null)
  const maxValue = Math.max(1, ...visible.map((point) => point.primary + (point.secondary ?? 0)))

  return (
    <figure className="rounded-[22px] border border-border/80 bg-card p-5 shadow-sm sm:p-6">
      <figcaption className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[15px] font-semibold tracking-tight">{title}</span>
        <span className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--sig-lb)]" aria-hidden="true" />
              {secondaryLabel}
            </span>
          )}
        </span>
      </figcaption>
      {visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-faint"><Trans>Aucune donnée pour cette période.</Trans></p>
      ) : (
        <>
          <div
            role="img"
            aria-label={t`Graphique de données sur ${visible.length} jours`}
            className="relative flex h-40 items-end gap-1 border-b border-border bg-[linear-gradient(to_bottom,transparent_24%,var(--border)_25%,transparent_26%,transparent_49%,var(--border)_50%,transparent_51%,transparent_74%,var(--border)_75%,transparent_76%)] px-1 sm:h-44"
          >
            {visible.map((point) => {
              const primaryHeight = Math.max(2, (point.primary / maxValue) * 100)
              const secondaryHeight = point.secondary ? (point.secondary / maxValue) * 100 : 0
              return (
                <button
                  key={point.date}
                  title={`${formatDate(point.date, i18n.locale)} · ${primaryLabel}: ${point.primary}${secondaryLabel ? ` · ${secondaryLabel}: ${point.secondary ?? 0}` : ''}`}
                  onClick={() => setSelectedPoint(point)}
                  className="flex h-full min-w-0 flex-1 flex-col justify-end gap-px rounded-sm outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {secondaryLabel && (
                    <div className="w-full rounded-t-sm bg-[var(--sig-lb)] opacity-75 transition-opacity hover:opacity-100" style={{ height: `${secondaryHeight}%` }} />
                  )}
                  <div className="w-full rounded-t-sm bg-primary transition-opacity hover:opacity-80" style={{ height: `${primaryHeight}%` }} />
                </button>
              )
            })}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-faint" aria-hidden="true">
            <span>{formatDate(visible[0].date, i18n.locale)}</span>
            <span>{formatDate(visible[visible.length - 1].date, i18n.locale)}</span>
          </div>
        </>
      )}
      {selectedPoint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={() => setSelectedPoint(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="chart-detail-title" className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground"><Trans>Détail du graphique</Trans></p>
                <h2 id="chart-detail-title" className="mt-1 text-lg font-semibold">{formatDate(selectedPoint.date, i18n.locale)}</h2>
              </div>
              <button type="button" onClick={() => setSelectedPoint(null)} className="rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><Trans>Fermer</Trans></button>
            </div>
            <dl className="mt-5 divide-y divide-border rounded-xl border border-border">
              <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <dt className="text-muted-foreground">{primaryLabel}</dt>
                <dd className="font-semibold tabular-nums">{i18n.number(selectedPoint.primary)}</dd>
              </div>
              {secondaryLabel && (
                <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <dt className="text-muted-foreground">{secondaryLabel}</dt>
                  <dd className="font-semibold tabular-nums">{i18n.number(selectedPoint.secondary ?? 0)}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      )}
    </figure>
  )
}

export function StatusBadge({ status }: { status: AccountStatus }) {
  const label: Record<AccountStatus, React.ReactNode> = {
    pending_email: <Trans>E-mail à confirmer</Trans>,
    onboarding: <Trans>Profil à compléter</Trans>,
    pending_review: <Trans>En attente</Trans>,
    active: <Trans>Actif</Trans>,
    rejected: <Trans>Refusé</Trans>,
    suspended: <Trans>Suspendu</Trans>,
  }
  const tone: Record<AccountStatus, string> = {
    pending_email: 'border-warning/30 text-warning',
    onboarding: 'border-warning/30 text-warning',
    pending_review: 'border-warning/30 text-warning',
    active: 'border-success/30 text-success',
    rejected: 'border-destructive/30 text-destructive',
    suspended: 'border-destructive/30 text-destructive',
  }
  return <span className={cn('inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium', tone[status])}>{label[status]}</span>
}

export function AdminStatusBadge({ status }: { status: AdminUserStatus }) {
  const label: Record<AdminUserStatus, React.ReactNode> = {
    active: <Trans>Actif</Trans>,
    inactive: <Trans>Inactif</Trans>,
    pending: <Trans>En attente</Trans>,
    rejected: <Trans>Refusé</Trans>,
    suspended: <Trans>Suspendu</Trans>,
  }
  const tone: Record<AdminUserStatus, string> = {
    active: 'border-success/30 text-success',
    inactive: 'border-destructive/30 text-destructive',
    pending: 'border-warning/30 text-warning',
    rejected: 'border-destructive/30 text-destructive',
    suspended: 'border-destructive/30 text-destructive',
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium', tone[status])}>
      {(status === 'active' || status === 'inactive') && <span className={cn('size-1.5 rounded-full animate-pulse', status === 'active' ? 'bg-success' : 'bg-destructive')} aria-hidden="true" />}
      {label[status]}
    </span>
  )
}

export function formatDate(value: string | null, locale: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)
}

export function formatDateTime(value: string | null, locale: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function compactPoints(points: ChartPoint[]): ChartPoint[] {
  if (points.length <= 31) return points
  const bucketSize = Math.ceil(points.length / 31)
  const buckets: ChartPoint[] = []
  for (let start = 0; start < points.length; start += bucketSize) {
    const bucket = points.slice(start, start + bucketSize)
    buckets.push({
      date: bucket[bucket.length - 1].date,
      primary: bucket.reduce((sum, point) => sum + point.primary, 0),
      secondary: bucket.reduce((sum, point) => sum + (point.secondary ?? 0), 0),
    })
  }
  return buckets
}
