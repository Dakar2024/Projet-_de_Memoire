import { useState, type ReactNode } from 'react'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import type { AccessRequest, AdminDashboardResponse, AdminUser, PresencePeriod } from '@/shared/api/contracts'
import { PROFESSION_SHORT_LABELS } from '@/features/auth/professions'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { CHART, chartGeometry } from '../line-chart'
import { oldestRequests } from '../pending'
import { serviceLevel } from '../quality'
import { accessRequestsQuery, adminAnalyticsQuery, adminPresenceQuery, dashboardQuery, presenceListQuery } from '../hooks'
import { Avatar, PageHeader, Seg, formatRelative } from './AdminUi'
import { useAccessDecision } from './useAccessDecision'

type PresenceFilter = 'online' | 'offline' | 'all'
// Five rows fit the card of the mock-up: the rest is grouped under "other functions".
const PROFESSION_ROWS = 5
const PRESENCE_ROWS = 6

/** Overview centred on people: who is registered, who is connected now, who waits for a decision. */
export function AdminDashboard() {
  const { data } = useSuspenseQuery(dashboardQuery(1))
  const requests = useSuspenseQuery(accessRequestsQuery).data
  const { t } = useLingui()
  const counts = data.users

  return (
    <>
      <PageHeader
        crumb={<Trans>Pilotage / Vue d’ensemble</Trans>}
        title={<Trans>Vue d’ensemble</Trans>}
        sub={<Trans>Qui utilise Genomica, et qui est connecté en ce moment.</Trans>}
      />
      <section aria-label={t`Utilisateurs`} className="gx-kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' }}>
        <div className="gx-kpi" style={{ gap: 10 }}>
          <span className="gx-kpi-label">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--gx-teal)" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></svg>
            <Trans>Utilisateurs inscrits</Trans>
          </span>
          <span className="gx-kpi-value" style={{ fontSize: 32 }}>{counts.total}</span>
          <div className="gx-bar" style={{ height: 8, display: 'flex', overflow: 'hidden' }} role="img" aria-label={t`${counts.online} en ligne sur ${counts.total}`}>
            <div style={{ background: 'var(--gx-green)', width: `${counts.total ? (counts.online / counts.total) * 100 : 0}%` }} />
          </div>
          <span className="gx-note"><Trans>{counts.online} en ligne · {counts.offline} hors ligne · {counts.total - counts.online - counts.offline} sans accès ouvert</Trans></span>
        </div>
        <div className="gx-kpi" style={{ gap: 10 }}>
          <span className="gx-kpi-label">
            <span className="gx-dot-online gx-pulse" style={{ width: 10, height: 10 }} aria-hidden="true" />
            <Trans>En ligne maintenant</Trans>
          </span>
          <span className="gx-kpi-value" style={{ fontSize: 32, color: 'var(--gx-green-text)' }}>{counts.online}</span>
          <span className="gx-note"><Trans>Activité dans les 5 dernières minutes</Trans></span>
        </div>
        <div className="gx-kpi" style={{ gap: 10 }}>
          <span className="gx-kpi-label">
            <span className="gx-dot-offline" style={{ width: 10, height: 10 }} aria-hidden="true" />
            <Trans>Hors ligne</Trans>
          </span>
          <span className="gx-kpi-value" style={{ fontSize: 32 }}>{counts.offline}</span>
          <span className="gx-note"><Trans>Comptes ouverts, sans activité ces 5 dernières minutes</Trans></span>
        </div>
        <LocalizedLink to="/admin/requests" className="gx-kpi" style={{ gap: 10 }}>
          <span className="gx-kpi-label">
            <span className="gx-dot-pending" style={{ width: 10, height: 10 }} aria-hidden="true" />
            <Trans>En attente de validation</Trans>
          </span>
          <span className="gx-kpi-value" style={{ fontSize: 32, color: 'var(--gx-orange-text)' }}>{requests.length}</span>
          <span style={{ fontSize: 12.5, color: 'var(--gx-teal)', fontWeight: 500 }}><Trans>Examiner les demandes →</Trans></span>
        </LocalizedLink>
      </section>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'stretch' }}>
        <ConnectedChart />
        <Presence counts={counts} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 14 }}>
        <ToDecide requests={requests} />
        <Professions professions={data.professions} />
        <ServiceState />
      </div>
      <p className="gx-foot"><Trans>« En ligne » = une activité dans les 5 dernières minutes ; l’administrateur n’est jamais compté.</Trans></p>
    </>
  )
}

/** Distinct connected users per hour (24 h) or per day (7 and 30 days), with the value under the pointer. */
function ConnectedChart() {
  const { t, i18n } = useLingui()
  const [period, setPeriod] = useState<PresencePeriod>('day')
  const [hover, setHover] = useState<number | null>(null)
  const series = useQuery(adminPresenceQuery(period))
  const points = series.data?.points ?? []
  const geometry = chartGeometry(points.map((point) => point.users))
  const everyTick = { day: 4, week: 1, month: 6 }[period]
  const tick = (at: string) =>
    period === 'day'
      ? `${new Date(at).getHours().toString().padStart(2, '0')} h`
      : new Intl.DateTimeFormat(i18n.locale, period === 'week' ? { weekday: 'short' } : { day: 'numeric', month: 'short' }).format(new Date(at))
  const when = (at: string) =>
    new Intl.DateTimeFormat(i18n.locale, period === 'day' ? { weekday: 'long', hour: '2-digit', minute: '2-digit' } : { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(at))
  const subtitle = {
    day: t`Nombre de personnes connectées, heure par heure sur 24 heures`,
    week: t`Utilisateurs différents connectés chaque jour, 7 derniers jours`,
    month: t`Utilisateurs différents connectés chaque jour, 30 derniers jours`,
  }[period]
  const hovered = hover !== null && hover < points.length ? { point: points[hover], at: geometry.points[hover] } : null

  return (
    <section aria-labelledby="h-conn" className="gx-card" style={{ flex: '999 1 520px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <h2 id="h-conn" className="gx-h2"><Trans>Utilisateurs connectés</Trans></h2>
          <span className="gx-note">{subtitle}</span>
        </div>
        <Seg label={t`Période`} value={period} onChange={(value) => { setPeriod(value); setHover(null) }} options={[['day', '24 h'], ['week', t`7 j`], ['month', t`30 j`]]} />
      </div>
      <div style={{ position: 'relative', opacity: series.isFetching && !series.isPending ? 0.6 : 1 }} onMouseLeave={() => setHover(null)}>
        {series.isError ? (
          <p role="alert" className="gx-note" style={{ height: 250, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Trans>Le graphique n’a pas pu être chargé.</Trans>
          </p>
        ) : (
          <svg viewBox={`0 0 ${CHART.width} 230`} style={{ width: '100%', height: 250, display: 'block' }} role="img" aria-label={subtitle}>
            {geometry.grid.map((line) => (
              <g key={line.y}>
                <line x1={CHART.left} x2={CHART.right} y1={line.y} y2={line.y} stroke="var(--gx-line-soft)" />
                <text x="32" y={line.y + 4} textAnchor="end" fontSize="11" fill="var(--gx-faint)">{line.label}</text>
              </g>
            ))}
            <path d={geometry.area} fill="var(--gx-green)" fillOpacity="0.12" />
            <path d={geometry.line} fill="none" stroke="var(--gx-green)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
            {points.map((point, index) =>
              index % everyTick === 0 ? (
                <text key={point.at} x={geometry.points[index].x} y="224" textAnchor="middle" fontSize="11" fill="var(--gx-faint)">{tick(point.at)}</text>
              ) : null,
            )}
            {hovered && (
              <>
                <line x1={hovered.at.x} x2={hovered.at.x} y1="8" y2={CHART.bottom} stroke="var(--gx-grey-dot)" strokeDasharray="3 3" />
                <circle cx={hovered.at.x} cy={hovered.at.y} r="5" fill="var(--gx-surface)" stroke="var(--gx-green)" strokeWidth="2.2" />
              </>
            )}
            {geometry.points.map((point, index) => (
              <rect key={index} x={point.x - geometry.step / 2} y="0" width={geometry.step} height="210" fill="transparent" onMouseEnter={() => setHover(index)} />
            ))}
          </svg>
        )}
        {hovered && (
          <div
            style={{
              position: 'absolute', top: 4, pointerEvents: 'none', background: 'var(--gx-surface)', border: '1px solid var(--gx-line)', borderRadius: 10,
              padding: '8px 10px', boxShadow: '0 8px 20px var(--gx-shadow)', display: 'flex', flexDirection: 'column', gap: 2,
              ...(hovered.at.x / CHART.width > 0.6
                ? { right: `${100 - (hovered.at.x / CHART.width) * 100 + 2}%` }
                : { left: `${(hovered.at.x / CHART.width) * 100 + 2}%` }),
            }}
          >
            <span style={{ fontSize: 12, color: 'var(--gx-muted)' }}>{when(hovered.point.at)}</span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              {period === 'day'
                ? <Trans>{hovered.point.users} utilisateurs connectés</Trans>
                : <Trans>{hovered.point.users} utilisateurs différents</Trans>}
            </span>
          </div>
        )}
      </div>
    </section>
  )
}

function Presence({ counts }: { counts: AdminDashboardResponse['users'] }) {
  const { t } = useLingui()
  const [filter, setFilter] = useState<PresenceFilter>('online')
  const list = useQuery(presenceListQuery(filter === 'all' ? undefined : filter))
  const people = list.data?.items.slice(0, PRESENCE_ROWS) ?? []
  const tabs: Array<[PresenceFilter, ReactNode, string]> = [
    ['online', <Trans key="on">En ligne ({counts.online})</Trans>, 'gx-dot-online'],
    ['offline', <Trans key="off">Hors ligne ({counts.offline})</Trans>, 'gx-dot-offline'],
    ['all', <Trans key="all">Tous</Trans>, ''],
  ]
  const foot = {
    online: <Trans>{counts.online} personnes en ligne</Trans>,
    offline: <Trans>Les {people.length} dernières visites sur {counts.offline}</Trans>,
    all: <Trans>{people.length} sur {counts.total}</Trans>,
  }[filter]

  return (
    <section aria-labelledby="h-who" className="gx-card" style={{ flex: '1 1 320px', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h2 id="h-who" className="gx-h2"><Trans>Présence</Trans></h2>
        <LocalizedLink to="/admin/users" style={{ fontSize: 12.5, fontWeight: 500 }}><Trans>Tous les utilisateurs</Trans></LocalizedLink>
      </div>
      <div role="tablist" aria-label={t`Filtre de présence`} className="gx-pills">
        {tabs.map(([id, label, dot]) => (
          <button key={id} type="button" role="tab" aria-selected={filter === id} className="gx-pill" onClick={() => setFilter(id)}>
            <span className={dot} style={dot ? undefined : { width: 8, height: 8, borderRadius: 999, background: 'var(--gx-border)' }} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
        {people.map((user) => <PresenceRow key={user.id} user={user} />)}
      </ul>
      {list.isPending && <span className="gx-note" role="status"><Trans>Chargement…</Trans></span>}
      {list.isSuccess && people.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--gx-muted)', padding: '12px 0' }}><Trans>Personne dans cette liste.</Trans></span>
      )}
      <span className="gx-foot">{foot}</span>
    </section>
  )
}

function PresenceRow({ user }: { user: AdminUser }) {
  const { i18n } = useLingui()
  const name = user.fullName || user.email
  const last = user.lastActivityAt ? formatRelative(user.lastActivityAt, i18n.locale) : null
  return (
    <li className="gx-row">
      <Avatar name={name} online={user.online} />
      <span style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <LocalizedLink to="/admin/users" search={{ user: user.id }} style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--gx-ink)', textDecoration: 'none', overflowWrap: 'anywhere' }}>
          {name}
        </LocalizedLink>
        <span style={{ fontSize: 12, color: 'var(--gx-muted)' }}>
          {user.profession ? i18n._(PROFESSION_SHORT_LABELS[user.profession]) : user.email}
        </span>
      </span>
      <span style={{ fontSize: 12, whiteSpace: 'nowrap', ...(user.online ? { color: 'var(--gx-green-text)', fontWeight: 500 } : { color: 'var(--gx-faint)' }) }}>
        {user.online ? <Trans>actif {last}</Trans> : last ? <Trans>vu {last}</Trans> : <Trans>jamais connecté</Trans>}
      </span>
    </li>
  )
}

/** Oldest requests first, decided in place; refusing from here sends no reason (the requests page allows one). */
function ToDecide({ requests }: { requests: AccessRequest[] }) {
  const { t } = useLingui()
  const decision = useAccessDecision()
  const shown = oldestRequests(requests)
  return (
    <section aria-labelledby="h-todo" className="gx-card" style={{ gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 id="h-todo" className="gx-h2"><Trans>À traiter</Trans></h2>
        <LocalizedLink to="/admin/requests" style={{ fontSize: 12.5, fontWeight: 500 }}><Trans>Toutes les demandes</Trans></LocalizedLink>
      </div>
      {shown.length === 0 && <span className="gx-note"><Trans>Aucune demande en attente.</Trans></span>}
      {shown.map((request) => {
        const name = request.fullName || request.email
        return (
          <div key={request.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--gx-line-row)' }}>
            <span style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, overflowWrap: 'anywhere' }}>{name}</span>
              <span style={{ fontSize: 12, color: 'var(--gx-muted)' }}>{request.organization ?? request.email}</span>
            </span>
            <span style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="gx-btn gx-btn-sm gx-btn-primary" disabled={decision.isPending} aria-label={t`Valider ${name}`} onClick={() => decision.submit(request, 'approve')}>
                <Trans>Valider</Trans>
              </button>
              <button
                type="button"
                className="gx-btn gx-btn-sm"
                disabled={decision.isPending}
                aria-label={t`Refuser ${name}`}
                onClick={() => window.confirm(t`Refuser la demande de ${name} ? Un e-mail de refus sans motif lui sera envoyé.`) && decision.submit(request, 'reject')}
              >
                <Trans>Refuser</Trans>
              </button>
            </span>
          </div>
        )
      })}
    </section>
  )
}

function Professions({ professions }: { professions: AdminDashboardResponse['professions'] }) {
  const { t, i18n } = useLingui()
  const label = (profession: AdminDashboardResponse['professions'][number]['profession']) =>
    profession ? i18n._(PROFESSION_SHORT_LABELS[profession]) : t`Fonction non renseignée`
  const rows = professions.length > PROFESSION_ROWS
    ? [
        ...professions.slice(0, PROFESSION_ROWS - 1).map((row) => ({ label: label(row.profession), count: row.count })),
        { label: t`Autres fonctions`, count: professions.slice(PROFESSION_ROWS - 1).reduce((sum, row) => sum + row.count, 0) },
      ]
    : professions.map((row) => ({ label: label(row.profession), count: row.count }))
  const max = Math.max(1, ...rows.map((row) => row.count))
  return (
    <section aria-labelledby="h-prof" className="gx-card" style={{ gap: 10 }}>
      <h2 id="h-prof" className="gx-h2"><Trans>Utilisateurs par fonction</Trans></h2>
      {rows.length === 0 && <span className="gx-note"><Trans>Aucun utilisateur pour l’instant.</Trans></span>}
      {rows.map((row) => (
        <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ color: 'var(--gx-text)' }}>{row.label}</span>
            <span className="gx-num" style={{ fontWeight: 600 }}>{row.count}</span>
          </div>
          <div className="gx-bar"><div style={{ width: `${Math.round((row.count / max) * 100)}%` }} /></div>
        </div>
      ))}
    </section>
  )
}

/** Only what the API measures: the assistant over the last 24 hours. */
function ServiceState() {
  const { i18n } = useLingui()
  const analytics = useQuery(adminAnalyticsQuery(1)).data
  const seconds = (ms: number | null) =>
    ms === null ? '—' : `${new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 1 }).format(ms / 1000)} s`
  const rows: Array<[ReactNode, string]> = analytics
    ? [
        [<Trans key="p95">Assistant · délai de réponse (p95)</Trans>, seconds(analytics.p95LatencyMs)],
        [<Trans key="rate">Réponses réussies</Trans>, analytics.requests ? i18n.number(analytics.successRate, { style: 'percent', maximumFractionDigits: 1 }) : '—'],
        [<Trans key="calls">Questions à l’assistant</Trans>, i18n.number(analytics.requests)],
      ]
    : []
  const level = analytics ? serviceLevel(analytics.requests, analytics.successRate) : 'idle'
  const dot = { idle: 'var(--gx-green)', healthy: 'var(--gx-green)', watch: 'var(--gx-pending)', degraded: 'var(--gx-red-text)' }[level]
  return (
    <section aria-labelledby="h-svc" className="gx-card" style={{ gap: 10 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <h2 id="h-svc" className="gx-h2"><Trans>État du service</Trans></h2>
        <span className="gx-note"><Trans>Dernières 24 heures</Trans></span>
      </div>
      {rows.map(([label, value], index) => (
        <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--gx-line-row)', fontSize: 13 }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, flex: 'none', background: dot }} />
          <span style={{ flex: 1, color: 'var(--gx-text)' }}>{label}</span>
          <span className="gx-num" style={{ fontWeight: 500 }}>{value}</span>
        </div>
      ))}
    </section>
  )
}
