import type { ReactNode } from 'react'
import { Trans } from '@lingui/react/macro'
import type { AccountStatus, AdminUserStatus } from '@/shared/api/contracts'
import { NotificationBell } from './NotificationBell'

/** Breadcrumb, title and subtitle on the left; page actions then the notification bell on the right. */
export function PageHeader({ crumb, title, sub, right }: { crumb: ReactNode; title: ReactNode; sub: ReactNode; right?: ReactNode }) {
  return (
    <header className="gx-head">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span className="gx-crumb">{crumb}</span>
        <h1 className="gx-h1">{title}</h1>
        <span className="gx-sub">{sub}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        {right}
        <NotificationBell />
      </div>
    </header>
  )
}

/** Grey segmented control of the mock-up (periods, filters with few values). */
export function Seg<T extends string | number>({ label, options, value, onChange }: {
  label: string
  options: ReadonlyArray<readonly [T, ReactNode]>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="gx-seg">
      {options.map(([id, text]) => (
        <button key={String(id)} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  )
}

export function Kpi({ label, value, note }: { label: ReactNode; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="gx-kpi">
      <span className="gx-kpi-label">{label}</span>
      <span className="gx-kpi-value">{value}</span>
      {note && <span className="gx-note">{note}</span>}
    </div>
  )
}

const PENDING_STEP: Partial<Record<AccountStatus, ReactNode>> = {
  pending_review: <Trans>À valider</Trans>,
  pending_activation: <Trans>Activation en attente</Trans>,
}

const STATUS_TONE: Record<AdminUserStatus, string> = {
  active: 'gx-tag-green',
  inactive: 'gx-tag-grey',
  pending: 'gx-tag-orange',
  rejected: 'gx-tag-red',
  suspended: 'gx-tag-grey',
}

export function StatusTag({ status, accountStatus }: { status: AdminUserStatus; accountStatus?: AccountStatus }) {
  const label: Record<AdminUserStatus, ReactNode> = {
    active: <Trans>Actif</Trans>,
    inactive: <Trans>Inactif</Trans>,
    pending: (accountStatus && PENDING_STEP[accountStatus]) ?? <Trans>En attente</Trans>,
    rejected: <Trans>Refusé</Trans>,
    suspended: <Trans>Suspendu</Trans>,
  }
  return <span className={`gx-tag ${STATUS_TONE[status]}`}>{label[status]}</span>
}

/** Teal initials disc; with `online` set, the green or grey presence dot of the mock-up. */
export function Avatar({ name, online, size = 34 }: { name: string; online?: boolean; size?: number }) {
  return (
    <span className="gx-av">
      <span style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">{initialsOf(name)}</span>
      {online !== undefined && (
        <span className="gx-av-dot" style={{ background: online ? 'var(--gx-green)' : 'var(--gx-grey-dot)' }} aria-hidden="true" />
      )}
    </span>
  )
}

/** "Dr Awa Ndiaye" → "AN"; an e-mail falls back to its first letters. */
export function initialsOf(name: string): string {
  const parts = name.replace(/^Dr\.?\s+/i, '').trim().split(/[\s@.]+/).filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?'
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

export function formatMinutes(value: number | null, locale: string): string {
  if (value === null) return '—'
  if (value < 1) return '< 1 min'
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)} min`
}
