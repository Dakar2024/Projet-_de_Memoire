import { Trans, useLingui } from '@lingui/react/macro'
import type { AccountStatus, AdminUserStatus } from '@/shared/api/contracts'
import { cn } from '@/lib/utils'
import type { PeriodDays } from '../hooks'

export function AdminPageHeading({
  title,
  description,
  action,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{title}</h1>
        {description && <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function PeriodSelect({ value, onChange }: { value: PeriodDays; onChange: (value: PeriodDays) => void }) {
  const { t } = useLingui()
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className="sr-only">{t`Période`}</span>
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value) as PeriodDays)}
        className="min-h-10 rounded-lg border border-input bg-card px-3 text-foreground"
      >
        <option value={7}>{t`7 derniers jours`}</option>
        <option value={30}>{t`30 derniers jours`}</option>
        <option value={90}>{t`90 derniers jours`}</option>
        <option value={365}>{t`12 derniers mois`}</option>
      </select>
    </label>
  )
}

export function MetricCard({
  label,
  value,
  detail,
  tone = 'default',
}: {
  label: React.ReactNode
  value: string | number
  detail?: React.ReactNode
  tone?: 'default' | 'warning' | 'danger'
}) {
  return (
    <div className="flex min-h-32 flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <div>
        <p
          className={cn(
            'text-3xl font-semibold tracking-tight',
            tone === 'warning' && 'text-warning',
            tone === 'danger' && 'text-destructive',
          )}
        >
          {value}
        </p>
        {detail && <p className="mt-1 text-xs text-faint">{detail}</p>}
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
  const maxValue = Math.max(1, ...visible.map((point) => point.primary + (point.secondary ?? 0)))

  return (
    <figure className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <figcaption className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">{title}</span>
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
            className="flex h-36 items-end gap-1 border-b border-border px-1"
          >
            {visible.map((point) => {
              const primaryHeight = Math.max(2, (point.primary / maxValue) * 100)
              const secondaryHeight = point.secondary ? (point.secondary / maxValue) * 100 : 0
              return (
                <div
                  key={point.date}
                  title={`${formatDate(point.date, i18n.locale)} · ${primaryLabel}: ${point.primary}${secondaryLabel ? ` · ${secondaryLabel}: ${point.secondary ?? 0}` : ''}`}
                  className="flex h-full min-w-0 flex-1 flex-col justify-end"
                >
                  {secondaryLabel && (
                    <div className="w-full rounded-t-sm bg-[var(--sig-lb)]" style={{ height: `${secondaryHeight}%` }} />
                  )}
                  <div className="w-full rounded-t-sm bg-primary" style={{ height: `${primaryHeight}%` }} />
                </div>
              )
            })}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-faint" aria-hidden="true">
            <span>{formatDate(visible[0].date, i18n.locale)}</span>
            <span>{formatDate(visible[visible.length - 1].date, i18n.locale)}</span>
          </div>
        </>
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
    pending_email: 'border-warning/30 bg-warning/10 text-warning',
    onboarding: 'border-warning/30 bg-warning/10 text-warning',
    pending_review: 'border-warning/30 bg-warning/10 text-warning',
    active: 'border-success/30 bg-success/10 text-success',
    rejected: 'border-destructive/30 bg-destructive/10 text-destructive',
    suspended: 'border-destructive/30 bg-destructive/10 text-destructive',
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
    active: 'border-success/30 bg-success/10 text-success',
    inactive: 'border-warning/30 bg-warning/10 text-warning',
    pending: 'border-warning/30 bg-warning/10 text-warning',
    rejected: 'border-destructive/30 bg-destructive/10 text-destructive',
    suspended: 'border-destructive/30 bg-destructive/10 text-destructive',
  }
  return <span className={cn('inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium', tone[status])}>{label[status]}</span>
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
