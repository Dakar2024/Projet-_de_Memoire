import { useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { ArrowRight, UserRoundCheck, Users, Clock3, ShieldAlert } from 'lucide-react'
import { AdminPageHeading, MetricCard, PeriodSelect, TrendChart, formatDateTime } from './AdminUi'
import { dashboardQuery, type PeriodDays } from '../hooks'

export function AdminDashboard() {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/dashboard' })
  const [days, setDays] = useState<PeriodDays>(30)
  const { data } = useSuspenseQuery(dashboardQuery(days))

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
        description={<Trans>Vue d’ensemble des comptes, de leur activité et des dernières opérations administratives.</Trans>}
        action={<PeriodSelect value={days} onChange={setDays} />}
      />

      <section aria-label={t`Indicateurs des comptes`} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label={<Trans>Utilisateurs</Trans>} value={i18n.number(data.users.total)} />
        <MetricCard label={<Trans>Actifs · 30 jours</Trans>} value={i18n.number(data.users.active)} tone="default" />
        <MetricCard label={<Trans>Inactifs · 30 jours</Trans>} value={i18n.number(data.users.inactive)} tone="warning" />
        <MetricCard label={<Trans>À valider</Trans>} value={i18n.number(data.users.pending)} tone="warning" />
        <MetricCard label={<Trans>Suspendus</Trans>} value={i18n.number(data.users.suspended)} tone="danger" />
      </section>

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

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="font-semibold"><Trans>Dernières activités administratives</Trans></h2>
            <p className="mt-1 text-sm text-muted-foreground"><Trans>Opérations récentes sur les comptes et les paramètres.</Trans></p>
          </div>
          <Link
            to="/$lang/admin/audit"
            params={{ lang }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary/10"
          >
            <Trans>Tout voir</Trans>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        {data.recentActivities.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground"><Trans>Aucune activité administrative récente.</Trans></p>
        ) : (
          <ul className="divide-y divide-border">
            {data.recentActivities.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <ShieldAlert className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium"><AuditAction action={entry.action} /></p>
                    <p className="truncate text-xs text-muted-foreground">
                      {entry.actorEmail ?? t`Système`} · {entry.targetType ?? t`cible`} {entry.targetId ?? ''}
                    </p>
                  </div>
                </div>
                <time dateTime={entry.createdAt} className="text-xs text-faint">
                  {formatDateTime(entry.createdAt, i18n.locale)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-5 py-4">
          <h2 className="font-semibold"><Trans>Activité récente des utilisateurs</Trans></h2>
          <p className="mt-1 text-sm text-muted-foreground"><Trans>Connexions et questions, sans contenu des conversations.</Trans></p>
        </div>
        {data.recentPlatformActivity.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground"><Trans>Aucune activité utilisateur récente.</Trans></p>
        ) : (
          <ul className="divide-y divide-border">
            {data.recentPlatformActivity.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{event.fullName || event.email || t`Compte supprimé`}</p>
                  <p className="text-xs text-muted-foreground"><ActivityLabel eventType={event.eventType} />{event.email ? ` · ${event.email}` : ''}</p>
                </div>
                <time dateTime={event.occurredAt} className="text-xs text-faint">
                  {formatDateTime(event.occurredAt, i18n.locale)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <QuickLink to="/$lang/admin/users" lang={lang} icon={<Users aria-hidden="true" />} label={<Trans>Gérer les utilisateurs</Trans>} />
        <QuickLink to="/$lang/admin/requests" lang={lang} icon={<Clock3 aria-hidden="true" />} label={<Trans>Examiner les demandes</Trans>} />
        <QuickLink to="/$lang/admin/activity" lang={lang} icon={<UserRoundCheck aria-hidden="true" />} label={<Trans>Suivre l’activité</Trans>} />
      </section>
    </div>
  )
}

function QuickLink({
  to,
  lang,
  icon,
  label,
}: {
  to: '/$lang/admin/users' | '/$lang/admin/requests' | '/$lang/admin/activity'
  lang: string
  icon: React.ReactNode
  label: React.ReactNode
}) {
  return (
    <Link
      to={to}
      params={{ lang }}
      className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 font-medium shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/50"
    >
      <span className="flex items-center gap-3">{icon}{label}</span>
      <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}

function AuditAction({ action }: { action: string }) {
  switch (action) {
    case 'user.approve':
      return <Trans>Demande approuvée</Trans>
    case 'user.reject':
      return <Trans>Demande refusée</Trans>
    case 'user.suspend':
      return <Trans>Compte suspendu</Trans>
    case 'user.reactivate':
      return <Trans>Compte réactivé</Trans>
    case 'user.update':
      return <Trans>Compte modifié</Trans>
    case 'user.delete':
    case 'user.erase':
      return <Trans>Compte supprimé</Trans>
    case 'settings.update':
      return <Trans>Paramètres modifiés</Trans>
    default:
      return action
  }
}

function ActivityLabel({ eventType }: { eventType: string }) {
  if (eventType === 'login') return <Trans>Connexion</Trans>
  if (eventType === 'logout') return <Trans>Déconnexion</Trans>
  if (eventType === 'question') return <Trans>Question à l’assistant</Trans>
  return <Trans>Autre activité</Trans>
}
