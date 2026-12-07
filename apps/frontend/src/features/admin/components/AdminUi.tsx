import { Trans, useLingui } from '@lingui/react/macro'
import type { AccountStatus, AdminUserStatus } from '@/shared/api/contracts'
import { MailWarning } from 'lucide-react'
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

export function StatusBadge({ status }: { status: AccountStatus }) {
  const label: Record<AccountStatus, React.ReactNode> = {
    pending_review: <Trans>En attente</Trans>,
    pending_activation: <Trans>Activation en attente</Trans>,
    active: <Trans>Actif</Trans>,
    rejected: <Trans>Refusé</Trans>,
    suspended: <Trans>Suspendu</Trans>,
  }
  const tone: Record<AccountStatus, string> = {
    pending_review: 'border-warning/30 text-warning',
    pending_activation: 'border-warning/30 text-warning',
    active: 'border-success/30 text-success',
    rejected: 'border-destructive/30 text-destructive',
    suspended: 'border-destructive/30 text-destructive',
  }
  return <span className={cn('inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium', tone[status])}>{label[status]}</span>
}

/** "Pending" alone hides who must act: the step (admin decides, user clicks the activation link) is shown instead. */
const PENDING_STEP: Partial<Record<AccountStatus, React.ReactNode>> = {
  pending_review: <Trans>À valider</Trans>,
  pending_activation: <Trans>Activation en attente</Trans>,
}

export function AdminStatusBadge({ status, accountStatus }: { status: AdminUserStatus; accountStatus?: AccountStatus }) {
  const label: Record<AdminUserStatus, React.ReactNode> = {
    active: <Trans>Actif</Trans>,
    inactive: <Trans>Inactif</Trans>,
    pending: (accountStatus && PENDING_STEP[accountStatus]) ?? <Trans>En attente</Trans>,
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

const RELATIVE_STEPS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ['minute', 60],
  ['hour', 24],
  ['day', 30],
  ['month', 12],
  ['year', Number.POSITIVE_INFINITY],
]

/** "il y a 2 h": how long a request has been waiting reads faster than a date. */
export function formatRelative(value: string, locale: string, now = Date.now()): string {
  const elapsed = (Date.parse(value) - now) / 60_000
  if (Number.isNaN(elapsed)) return '—'
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
  // Under a minute, "now" reads better than "this minute".
  if (Math.abs(elapsed) < 1) return format.format(0, 'second')
  let amount = elapsed
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(amount) < size) return format.format(Math.round(amount), unit)
    amount /= size
  }
  return format.format(Math.round(amount), 'year')
}

/** Marks accounts admitted through a personal domain opened by the admin (approach kept on 2026-12-08). */
export function PersonalEmailBadge() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
      <MailWarning className="size-3" aria-hidden="true" />
      <Trans>Adresse personnelle</Trans>
    </span>
  )
}
