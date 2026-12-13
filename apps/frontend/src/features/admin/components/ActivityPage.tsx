import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { heatLevel, HEAT_SHADES } from '../heatmap'
import { adminActivityQuery, type PeriodDays } from '../hooks'
import { Kpi, PageHeader, Seg, formatDateTime, formatMinutes } from './AdminUi'

type Period = Extract<PeriodDays, 7 | 30 | 90>
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
// ISO weekdays, Monday first, as the backend sends them.
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const

/** How and when professionals use Genomica: sessions, questions, the week × hour map, the latest sessions. */
export function ActivityPage() {
  const { t, i18n } = useLingui()
  const [days, setDays] = useState<Period>(30)
  const [cell, setCell] = useState<{ weekday: number; hour: number; questions: number } | null>(null)
  const activity = useQuery(adminActivityQuery(days))
  const data = activity.data
  const summary = data?.summary
  const counts = new Map((data?.heatmap ?? []).map((item) => [`${item.weekday}-${item.hour}`, item.questions]))
  const peak = Math.max(0, ...counts.values())
  // 2026-12-14 is a Monday: shifting it gives localised weekday names without a hand-written list.
  const dayName = (weekday: number, style: 'short' | 'long') =>
    new Intl.DateTimeFormat(i18n.locale, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, 13 + weekday)))
  const number = (value: number | undefined) => (value === undefined ? '…' : i18n.number(value))
  const perSession = summary && summary.sessionCount ? summary.questionCount / summary.sessionCount : null

  return (
    <>
      <PageHeader
        crumb={<Trans>Pilotage / Activité</Trans>}
        title={<Trans>Activité</Trans>}
        sub={<Trans>Comment et quand les professionnels utilisent Genomica.</Trans>}
        right={<Seg label={t`Période`} value={days} onChange={setDays} options={[[7, t`7 j`], [30, t`30 j`], [90, t`90 j`]]} />}
      />
      {activity.isError && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--gx-red-text)' }}><Trans>L’activité n’a pas pu être chargée.</Trans></p>}
      <section aria-label={t`Indicateurs`} className="gx-kpis" style={{ opacity: activity.isFetching && !activity.isPending ? 0.6 : 1 }}>
        <Kpi label={<Trans>Sessions</Trans>} value={number(summary?.sessionCount)} note={<Trans>Une session = une visite connectée</Trans>} />
        <Kpi
          label={<Trans>Questions posées</Trans>}
          value={number(summary?.questionCount)}
          note={perSession === null ? <Trans>Aucune session sur la période</Trans> : <Trans>{i18n.number(perSession, { maximumFractionDigits: 1 })} questions par session</Trans>}
        />
        <Kpi label={<Trans>Durée médiane</Trans>} value={summary ? formatMinutes(summary.medianSessionMinutes, i18n.locale) : '…'} note={<Trans>Par session</Trans>} />
        <Kpi label={<Trans>Utilisateurs actifs</Trans>} value={number(summary?.questioningUsers)} note={<Trans>Au moins une question</Trans>} />
      </section>
      <section aria-labelledby="h-heat" className="gx-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <h2 id="h-heat" className="gx-h2"><Trans>Quand Genomica est utilisé</Trans></h2>
            <span className="gx-note"><Trans>Questions posées par jour de la semaine et par heure (heure de Dakar, UTC)</Trans></span>
          </div>
          <span role="status" style={{ fontSize: 13, fontWeight: 500, background: 'var(--gx-line-row)', borderRadius: 8, padding: '6px 10px', alignSelf: 'flex-start' }}>
            {cell ? <Trans>{dayName(cell.weekday, 'long')}, {cell.hour} h : {cell.questions} questions</Trans> : <Trans>Survolez une case</Trans>}
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 620 }} onMouseLeave={() => setCell(null)}>
            {WEEKDAYS.map((weekday) => (
              <div key={weekday} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                <span style={{ width: 34, fontSize: 11.5, color: 'var(--gx-muted)', textTransform: 'capitalize' }}>{dayName(weekday, 'short')}</span>
                {HOURS.map((hour) => {
                  const questions = counts.get(`${weekday}-${hour}`) ?? 0
                  const on = cell?.weekday === weekday && cell.hour === hour
                  return (
                    <div
                      key={hour}
                      onMouseEnter={() => setCell({ weekday, hour, questions })}
                      title={t`${dayName(weekday, 'long')}, ${hour} h : ${questions} questions`}
                      style={{ flex: 1, height: 22, borderRadius: 4, background: HEAT_SHADES[heatLevel(questions, peak)], boxShadow: on ? '0 0 0 2px var(--gx-ink)' : undefined }}
                    />
                  )
                })}
              </div>
            ))}
            <div style={{ display: 'flex', gap: 3, paddingLeft: 37, fontSize: 11, color: 'var(--gx-faint)' }}>
              <span style={{ flex: 6 }}>0 h</span><span style={{ flex: 6 }}>6 h</span><span style={{ flex: 6 }}>12 h</span><span style={{ flex: 6 }}>18 h</span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--gx-muted)' }}>
          <Trans>Moins</Trans>
          {HEAT_SHADES.map((shade) => <span key={shade} style={{ width: 14, height: 14, borderRadius: 3, background: shade }} aria-hidden="true" />)}
          <Trans>Plus</Trans>
        </div>
      </section>
      <section aria-labelledby="h-sess" style={{ background: 'var(--gx-surface)', border: '1px solid var(--gx-line)', borderRadius: 14, overflowX: 'auto' }}>
        <h2 id="h-sess" className="gx-h2" style={{ padding: '16px 18px' }}><Trans>Sessions récentes</Trans></h2>
        <table className="gx-table" style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '40%' }}><Trans>Utilisateur</Trans></th>
              <th scope="col" style={{ width: '25%' }}><Trans>Début</Trans></th>
              <th scope="col" style={{ width: '15%' }}><Trans>Questions</Trans></th>
              <th scope="col" style={{ width: '20%' }}><Trans>Durée</Trans></th>
            </tr>
          </thead>
          <tbody>
            {(data?.sessions ?? []).map((session) => (
              <tr key={`${session.userId}-${session.startedAt}`}>
                <th scope="row" style={{ fontWeight: 600 }}>
                  <LocalizedLink to="/admin/users" search={{ user: session.userId }} style={{ color: 'var(--gx-ink)', textDecoration: 'none' }}>
                    {session.fullName || session.email}
                  </LocalizedLink>
                </th>
                <td><time dateTime={session.startedAt}>{formatDateTime(session.startedAt, i18n.locale)}</time></td>
                <td className="gx-num">{session.questions}</td>
                <td className="gx-num">{formatMinutes(session.durationMinutes, i18n.locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.sessions.length === 0 && (
          <p className="gx-note" style={{ padding: '24px 18px', margin: 0, textAlign: 'center' }}><Trans>Aucune session sur la période.</Trans></p>
        )}
      </section>
      <p className="gx-foot"><Trans>Une session va d’une connexion à la suivante ; sa durée s’arrête à la dernière question ou à la déconnexion. Le texte des questions n’est jamais affiché.</Trans></p>
    </>
  )
}
