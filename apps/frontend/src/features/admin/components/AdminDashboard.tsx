import { useState } from 'react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { Activity, Clock3, LogIn, UserRoundCheck, UserRoundX, Users } from 'lucide-react'
import { AdminPageHeading, MetricCard, PeriodSelect, TrendChart, formatDateTime } from './AdminUi'
import { adminUsersQuery, dashboardQuery, type PeriodDays } from '../hooks'

export function AdminDashboard() {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/dashboard' })
  const navigate = useNavigate()
  const [days, setDays] = useState<PeriodDays>(1)
  const [suspendedOpen, setSuspendedOpen] = useState(false)
  const { data } = useSuspenseQuery(dashboardQuery(days))
  const { data: suspendedUsers } = useSuspenseQuery(adminUsersQuery({ query: '', status: 'suspended', limit: 25, offset: 0 }))

  const registrationPoints = data.registrations.map((point) => ({ date: point.date, primary: point.count }))
  const activityPoints = data.activity.map((point) => ({
    date: point.date,
    primary: point.logins,
    secondary: point.questions,
  }))

  return (
    <div className="flex flex-col gap-7">
      <AdminPageHeading
        title={<Trans>Tableau de bord</Trans>}
        description={<Trans>Suivez les comptes, les validations et l’activité de la plateforme en un coup d’œil.</Trans>}
        action={<PeriodSelect value={days} onChange={setDays} />}
      />

      <section aria-label={t`Indicateurs des comptes`} className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-5">
        <MetricCard icon={<Users className="size-4" aria-hidden="true" />} label={<Trans>Utilisateurs</Trans>} value={i18n.number(data.users.total)} onClick={() => navigate({ to: '/$lang/admin/users', params: { lang } })} />
        <MetricCard icon={<UserRoundCheck className="size-4" aria-hidden="true" />} label={<ActivityStatusLabel days={days} variant="active" />} value={i18n.number(data.users.active)} onClick={() => navigate({ to: '/$lang/admin/users', params: { lang } })} />
        <MetricCard icon={<UserRoundX className="size-4" aria-hidden="true" />} label={<ActivityStatusLabel days={days} variant="inactive" />} value={i18n.number(data.users.inactive)} onClick={() => navigate({ to: '/$lang/admin/users', params: { lang } })} />
        <MetricCard icon={<Clock3 className="size-4" aria-hidden="true" />} label={<Trans>À valider</Trans>} value={i18n.number(data.users.pending)} onClick={() => navigate({ to: '/$lang/admin/requests', params: { lang } })} />
        <MetricCard icon={<Activity className="size-4" aria-hidden="true" />} label={<Trans>Suspendus</Trans>} value={i18n.number(data.users.suspended)} onClick={() => setSuspendedOpen(true)} />
      </section>

      {suspendedOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={() => setSuspendedOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="suspended-users-title" className="max-h-[80dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-destructive"><Trans>Comptes suspendus</Trans></p>
                <h2 id="suspended-users-title" className="mt-1 text-lg font-semibold">{i18n.number(suspendedUsers.total)} <Trans>utilisateur(s)</Trans></h2>
              </div>
              <button type="button" onClick={() => setSuspendedOpen(false)} className="rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><Trans>Fermer</Trans></button>
            </div>
            {suspendedUsers.items.length === 0 ? (
              <p className="mt-5 rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground"><Trans>Aucun compte suspendu.</Trans></p>
            ) : (
              <ul className="mt-5 divide-y divide-border rounded-xl border border-border">
                {suspendedUsers.items.map((user) => (
                  <li key={user.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{user.fullName || user.email}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p></div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive"><span className="size-1.5 rounded-full bg-destructive animate-pulse" aria-hidden="true" /><Trans>Suspendu</Trans></span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <section className="grid gap-4 xl:grid-cols-2" aria-label={t`Évolution des inscriptions et activité`}>
        <TrendChart
          title={<Trans>Évolution des inscriptions</Trans>}
          points={registrationPoints}
          primaryLabel={t`Inscriptions`}
        />
        <TrendChart
          title={<Trans>Activité de la plateforme</Trans>}
          points={activityPoints}
          primaryLabel={t`Connexions`}
          secondaryLabel={t`Questions à l’assistant`}
        />
      </section>

      <section className="overflow-hidden rounded-[22px] border border-border/80 bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-semibold tracking-tight"><Trans>Activité récente des utilisateurs</Trans></h2>
            <p className="mt-1 text-sm text-muted-foreground"><Trans>Connexions et questions, sans contenu des conversations.</Trans></p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-success/30 px-3 py-1.5 text-xs font-medium text-success">
            <span className="size-1.5 rounded-full bg-success animate-pulse" aria-hidden="true" />
            <Trans>Plateforme active</Trans>
          </span>
        </div>
        {data.recentPlatformActivity.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-12 text-center text-sm text-muted-foreground">
            <Activity className="size-6 text-faint" aria-hidden="true" />
            <Trans>Aucune activité utilisateur récente.</Trans>
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {data.recentPlatformActivity.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-muted/30 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border text-primary">
                    {event.eventType === 'login'
                      ? <LogIn className="size-4" aria-hidden="true" />
                      : <Activity className="size-4" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{event.fullName || event.email || t`Compte supprimé`}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      <ActivityLabel eventType={event.eventType} />{event.email ? ` · ${event.email}` : ''}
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

    </div>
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
