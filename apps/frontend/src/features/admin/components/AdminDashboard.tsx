import { useState, useTransition } from 'react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { Activity, Clock3, LogIn, MessageSquare, UserPlus, UserRoundCheck, UserRoundX, Users } from 'lucide-react'
import type { AdminDashboardResponse } from '@/shared/api/contracts'
import { AdminPageHeading, MetricCard, PeriodSelect, formatDateTime } from './AdminUi'
import { PendingRequests } from './PendingRequests'
import { ServiceQuality } from './ServiceQuality'
import { AccountSplit } from '../charts/AccountSplit'
import { ColumnChart } from '../charts/ColumnChart'
import { LineChart } from '../charts/LineChart'
import type { ChartSeries } from '../charts/ChartFrame'
import { foldRows } from '../charts/scale'
import { dashboardQuery, type PeriodDays } from '../hooks'

export function AdminDashboard() {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/dashboard' })
  const navigate = useNavigate()
  const [days, setDays] = useState<PeriodDays>(1)
  // A transition keeps the current charts on screen (dimmed) while the next period loads: no flash, no jump.
  const [isPending, startTransition] = useTransition()
  const { data } = useSuspenseQuery(dashboardQuery(days))
  const openUsers = (status?: 'active' | 'inactive' | 'pending' | 'suspended') =>
    navigate({ to: '/$lang/admin/users', params: { lang }, search: { status } })

  return (
    <div className="flex flex-col gap-7">
      <AdminPageHeading
        title={<Trans>Tableau de bord</Trans>}
        description={<Trans>Comptes à traiter et usage de la plateforme, sans aucun contenu des conversations.</Trans>}
        action={<PeriodSelect value={days} onChange={(value) => startTransition(() => setDays(value))} />}
      />

      <section aria-label={t`Indicateurs des comptes`} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={<Users className="size-4" aria-hidden="true" />} label={<Trans>Utilisateurs</Trans>} value={i18n.number(data.users.total)} onClick={() => openUsers()} />
        <MetricCard
          icon={<Clock3 className="size-4" aria-hidden="true" />}
          label={<Trans>À valider</Trans>}
          value={i18n.number(data.users.pending)}
          tone={data.users.pending > 0 ? 'warning' : 'default'}
          detail={data.users.pending > 0 ? <Trans>Demandes en attente de votre décision</Trans> : undefined}
          onClick={() => navigate({ to: '/$lang/admin/requests', params: { lang } })}
        />
        <MetricCard icon={<UserRoundCheck className="size-4" aria-hidden="true" />} label={<ActivityStatusLabel days={days} variant="active" />} value={i18n.number(data.users.active)} onClick={() => openUsers('active')} />
        <MetricCard icon={<UserRoundX className="size-4" aria-hidden="true" />} label={<Trans>Suspendus</Trans>} value={i18n.number(data.users.suspended)} onClick={() => openUsers('suspended')} />
      </section>

      {days === 1 ? <TodayTiles data={data} /> : <Trends data={data} dimmed={isPending} />}

      <section className="grid gap-4 lg:grid-cols-2" aria-label={t`Comptes, demandes et service`}>
        <div className="lg:row-span-2 [&>section]:h-full">
          <PendingRequests />
        </div>
        <ServiceQuality days={days} />
        <AccountSplit
          total={data.users.total}
          parts={[
            { key: 'active', label: <ActivityStatusLabel days={days} variant="active" />, count: data.users.active, color: 'var(--success)', onSelect: () => openUsers('active') },
            { key: 'inactive', label: <ActivityStatusLabel days={days} variant="inactive" />, count: data.users.inactive, color: 'var(--faint)', onSelect: () => openUsers('inactive') },
            { key: 'pending', label: <Trans>En attente de validation</Trans>, count: data.users.pending, color: 'var(--warning)', onSelect: () => openUsers('pending') },
            { key: 'suspended', label: <Trans>Suspendus</Trans>, count: data.users.suspended, color: 'var(--destructive)', onSelect: () => openUsers('suspended') },
            {
              key: 'other',
              label: <Trans>Autres (e-mail non confirmé, refusés)</Trans>,
              count: Math.max(0, data.users.total - data.users.active - data.users.inactive - data.users.pending - data.users.suspended),
              color: 'var(--border)',
            },
          ]}
        />
      </section>

      <RecentActivity events={data.recentPlatformActivity} />
    </div>
  )
}

/** "Today" is a single value per measure: tiles, never a one-bar chart. */
function TodayTiles({ data }: { data: AdminDashboardResponse }) {
  const { t, i18n } = useLingui()
  const today = data.activity.at(-1)
  return (
    <section aria-label={t`Activité du jour`} className="grid gap-3 sm:grid-cols-3">
      <MetricCard icon={<LogIn className="size-4" aria-hidden="true" />} label={<Trans>Connexions aujourd’hui</Trans>} value={i18n.number(today?.logins ?? 0)} />
      <MetricCard icon={<MessageSquare className="size-4" aria-hidden="true" />} label={<Trans>Questions aujourd’hui</Trans>} value={i18n.number(today?.questions ?? 0)} />
      <MetricCard icon={<UserPlus className="size-4" aria-hidden="true" />} label={<Trans>Inscriptions aujourd’hui</Trans>} value={i18n.number(data.registrations.at(-1)?.count ?? 0)} />
    </section>
  )
}

function Trends({ data, dimmed }: { data: AdminDashboardResponse; dimmed: boolean }) {
  const { t } = useLingui()
  const activitySeries: ChartSeries[] = [
    { key: 'logins', label: t`Connexions`, color: 'var(--chart-1)' },
    { key: 'questions', label: t`Questions`, color: 'var(--chart-2)' },
  ]
  const registrationSeries: ChartSeries = { key: 'count', label: t`Inscriptions`, color: 'var(--chart-1)' }
  const activity = foldRows(data.activity.map((d) => ({ date: d.date, values: { logins: d.logins, questions: d.questions } })))
  const registrations = foldRows(data.registrations.map((d) => ({ date: d.date, values: { count: d.count } })))
  const weeklyNote = <Trans>Totaux par semaine sur cette période.</Trans>

  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" aria-label={t`Évolution de l’activité et des inscriptions`}>
      <LineChart
        title={<Trans>Activité de la plateforme</Trans>}
        series={activitySeries}
        rows={activity.rows}
        weekly={activity.weekly}
        dimmed={dimmed}
        note={activity.weekly ? weeklyNote : undefined}
      />
      <ColumnChart
        title={<Trans>Nouvelles inscriptions</Trans>}
        series={registrationSeries}
        rows={registrations.rows}
        weekly={registrations.weekly}
        dimmed={dimmed}
        note={registrations.weekly ? weeklyNote : undefined}
      />
    </section>
  )
}

function RecentActivity({ events }: { events: AdminDashboardResponse['recentPlatformActivity'] }) {
  const { t, i18n } = useLingui()
  return (
    <section className="overflow-hidden rounded-[22px] border border-border/80 bg-card shadow-sm">
      <div className="border-b border-border/80 px-5 py-4 sm:px-6">
        <h2 className="font-semibold tracking-tight"><Trans>Activité récente des utilisateurs</Trans></h2>
        <p className="mt-1 text-sm text-muted-foreground"><Trans>Connexions et questions, sans contenu des conversations.</Trans></p>
      </div>
      {events.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-12 text-center text-sm text-muted-foreground">
          <Activity className="size-6 text-faint" aria-hidden="true" />
          <Trans>Aucune activité utilisateur récente.</Trans>
        </div>
      ) : (
        <ul className="divide-y divide-border/70">
          {events.map((event) => (
            <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border text-primary">
                  {event.eventType === 'login' ? <LogIn className="size-4" aria-hidden="true" /> : <Activity className="size-4" aria-hidden="true" />}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{event.fullName || event.email || t`Compte supprimé`}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    <ActivityLabel eventType={event.eventType} />
                    {event.email ? ` · ${event.email}` : ''}
                  </p>
                </div>
              </div>
              <time dateTime={event.occurredAt} className="pl-12 text-xs tabular-nums text-faint sm:pl-0">
                {formatDateTime(event.occurredAt, i18n.locale)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ActivityStatusLabel({
  days,
  variant,
}: {
  days: PeriodDays
  variant: 'active' | 'inactive'
}) {
  if (days === 1) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          className={variant === 'active' ? 'size-1.5 rounded-full bg-success animate-pulse' : 'size-1.5 rounded-full bg-destructive animate-pulse'}
          aria-hidden="true"
        />
        {variant === 'active' ? <Trans>Actif maintenant</Trans> : <Trans>Inactif maintenant</Trans>}
      </span>
    )
  }

  if (days === 365) {
    return variant === 'active' ? <Trans>Actifs · 12 mois</Trans> : <Trans>Inactifs · 12 mois</Trans>
  }

  return variant === 'active' ? <Trans>Actifs · {days} jours</Trans> : <Trans>Inactifs · {days} jours</Trans>
}

export { ActivityStatusLabel }

function ActivityLabel({ eventType }: { eventType: string }) {
  if (eventType === 'login') return <Trans>Connexion</Trans>
  if (eventType === 'logout') return <Trans>Déconnexion</Trans>
  if (eventType === 'question') return <Trans>Question à l’assistant</Trans>
  return <Trans>Autre activité</Trans>
}
