import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { Activity, CircleHelp, LogIn, UserRoundCheck, Users } from 'lucide-react'
import { useParams } from '@tanstack/react-router'
import { AdminPageHeading, MetricCard, PeriodSelect, formatDateTime } from './AdminUi'
import { adminActivityQuery, type PeriodDays } from '../hooks'

export function ActivityPage() {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/activity' })
  const [days, setDays] = useState<PeriodDays>(30)
  const { data } = useSuspenseQuery(adminActivityQuery(days))

  return (
    <div className="flex flex-col gap-7">
      <AdminPageHeading
        eyebrow={<Trans>Engagement</Trans>}
        title={<Trans>Activité des utilisateurs</Trans>}
        description={<Trans>Connexions et questions à l’assistant. Une session correspond à une connexion réussie.</Trans>}
        action={<PeriodSelect value={days} onChange={setDays} />}
      />
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label={t`Résumé d’activité`}>
        <MetricCard icon={<Activity className="size-4" aria-hidden="true" />} label={<Trans>Événements</Trans>} value={i18n.number(data.summary.totalEvents)} />
        <MetricCard icon={<LogIn className="size-4" aria-hidden="true" />} label={<Trans>Connexions</Trans>} value={i18n.number(data.summary.loginCount)} />
        <MetricCard icon={<Users className="size-4" aria-hidden="true" />} label={<Trans>Sessions</Trans>} value={i18n.number(data.summary.sessionCount)} />
        <MetricCard icon={<CircleHelp className="size-4" aria-hidden="true" />} label={<Trans>Questions à l’assistant</Trans>} value={i18n.number(data.summary.questionCount)} />
        <MetricCard
          icon={<UserRoundCheck className="size-4" aria-hidden="true" />}
          label={<Trans>Utilisateurs actifs / inactifs</Trans>}
          value={`${i18n.number(data.summary.inactiveUsers)} / ${i18n.number(data.summary.activeUsers)}`}
        />
      </section>

      <section className="overflow-hidden rounded-[22px] border border-border/80 bg-card shadow-sm">
        <div className="border-b border-border/80 px-5 py-4 sm:px-6">
          <h2 className="font-semibold"><Trans>Comptes inactifs</Trans></h2>
          <p className="mt-1 text-sm text-muted-foreground"><Trans>Aucune connexion réussie au cours des 30 derniers jours.</Trans></p>
        </div>
        {data.inactiveUsers.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground"><Trans>Aucun compte inactif.</Trans></p>
        ) : (
          <ul className="divide-y divide-border">
            {data.inactiveUsers.map((user) => (
              <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                <div className="min-w-0">
                  <Link to="/$lang/admin/users/$userId" params={{ lang, userId: user.id }} className="truncate text-sm font-medium hover:text-primary hover:underline">
                    {user.fullName || user.email}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </div>
                <div className="flex items-center gap-3 whitespace-nowrap text-xs text-muted-foreground">
                  <span><Trans>Dernière connexion</Trans>: {formatDateTime(user.lastLoginAt, i18n.locale)}</span>
                  <span><Trans>Sessions</Trans>: {i18n.number(user.loginCount)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-5 py-4">
          <h2 className="font-semibold"><Trans>Événements récents</Trans></h2>
          <p className="mt-1 text-sm text-muted-foreground"><Trans>Aucun contenu de conversation n’est affiché ici.</Trans></p>
        </div>
        {data.items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground"><Trans>Aucune activité pour cette période.</Trans></p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-muted/40 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Événement</Trans></th>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Utilisateur</Trans></th>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Date et heure</Trans></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((event) => (
                  <tr key={event.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-2 font-medium">
                        {event.eventType === 'login' ? <LogIn className="size-4 text-primary" aria-hidden="true" /> : <CircleHelp className="size-4 text-[var(--sig-lb)]" aria-hidden="true" />}
                        <ActivityLabel eventType={event.eventType} />
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {event.userId ? (
                        <Link to="/$lang/admin/users/$userId" params={{ lang, userId: event.userId }} className="font-medium hover:text-primary hover:underline">
                          {event.fullName || event.email || t`Compte supprimé`}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">{event.email || t`Compte supprimé`}</span>
                      )}
                      {event.email && <span className="mt-0.5 block text-xs text-muted-foreground">{event.email}</span>}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      <time dateTime={event.occurredAt}>{formatDateTime(event.occurredAt, i18n.locale)}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
        <Users className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p><Trans>Les statistiques d’inactivité sont calculées sur 30 jours. Les sessions affichées sont les connexions réussies enregistrées, pas des sessions simultanées.</Trans></p>
      </div>
    </div>
  )
}

function ActivityLabel({ eventType }: { eventType: string }) {
  switch (eventType) {
    case 'login':
      return <Trans>Connexion</Trans>
    case 'logout':
      return <Trans>Déconnexion</Trans>
    case 'question':
      return <Trans>Question à l’assistant</Trans>
    default:
      return <Trans>Autre activité</Trans>
  }
}
