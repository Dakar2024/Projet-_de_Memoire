import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { CHART, GRID_LINES, scaleTop } from '../line-chart'
import { adminAnalyticsQuery, adminSettingsQuery, type PeriodDays } from '../hooks'
import { Kpi, PageHeader, Seg } from './AdminUi'

type Period = Extract<PeriodDays, 7 | 30 | 90>
const BAR_GAP = 0.25

/** Usage and costs of the assistant, in the look of the mock-up; questions and answers are never shown. */
export function AnalyticsPage() {
  const { t, i18n } = useLingui()
  const [days, setDays] = useState<Period>(30)
  const analytics = useQuery(adminAnalyticsQuery(days))
  const budget = useQuery(adminSettingsQuery).data?.monthlyBudgetUsd
  const data = analytics.data
  const usd = (value: number) => new Intl.NumberFormat(i18n.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value)
  const ms = (value: number | null) => (value === null ? '—' : `${new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 1 }).format(value / 1000)} s`)

  return (
    <>
      <PageHeader
        crumb={<Trans>Système / Usage et coûts</Trans>}
        title={<Trans>Usage et coûts</Trans>}
        sub={<Trans>Appels à l’assistant, délais et dépenses. Les questions et les réponses n’apparaissent jamais ici.</Trans>}
        right={<Seg label={t`Période`} value={days} onChange={setDays} options={[[7, t`7 j`], [30, t`30 j`], [90, t`90 j`]]} />}
      />
      {analytics.isError && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--gx-red-text)' }}><Trans>Les indicateurs n’ont pas pu être chargés.</Trans></p>}
      <section aria-label={t`Indicateurs de l’assistant`} className="gx-kpis" style={{ opacity: analytics.isFetching && !analytics.isPending ? 0.6 : 1 }}>
        <Kpi label={<Trans>Questions à l’assistant</Trans>} value={data ? i18n.number(data.requests) : '…'} note={<Trans>Réussies ou en erreur</Trans>} />
        <Kpi
          label={<Trans>Réponses réussies</Trans>}
          value={data ? (data.requests ? i18n.number(data.successRate, { style: 'percent', maximumFractionDigits: 1 }) : '—') : '…'}
          note={<Trans>Sans erreur du service</Trans>}
        />
        <Kpi label={<Trans>Délai de réponse (p95)</Trans>} value={data ? ms(data.p95LatencyMs) : '…'} note={data ? <Trans>Moyenne : {ms(data.averageLatencyMs)}</Trans> : undefined} />
        <Kpi
          label={<Trans>Coût estimé</Trans>}
          value={data ? usd(data.totalCostUsd) : '…'}
          note={budget === undefined ? undefined : <Trans>Budget mensuel : {usd(budget)}</Trans>}
        />
      </section>
      <section aria-labelledby="h-req" className="gx-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <h2 id="h-req" className="gx-h2"><Trans>Questions par jour</Trans></h2>
            <span className="gx-note"><Trans>En vert les réponses réussies, en orange les erreurs</Trans></span>
          </div>
        </div>
        <DailyBars days={data?.byDay ?? []} />
      </section>
      <section aria-labelledby="h-models" style={{ background: 'var(--gx-surface)', border: '1px solid var(--gx-line)', borderRadius: 14, overflowX: 'auto' }}>
        <h2 id="h-models" className="gx-h2" style={{ padding: '16px 18px' }}><Trans>Utilisation par modèle</Trans></h2>
        <table className="gx-table" style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th scope="col"><Trans>Modèle</Trans></th>
              <th scope="col" style={{ textAlign: 'right' }}><Trans>Questions</Trans></th>
              <th scope="col" style={{ textAlign: 'right' }}><Trans>Délai moyen</Trans></th>
              <th scope="col" style={{ textAlign: 'right' }}><Trans>Coût estimé</Trans></th>
            </tr>
          </thead>
          <tbody>
            {(data?.byModel ?? []).map((model) => (
              <tr key={model.model ?? 'unknown'}>
                <th scope="row" style={{ fontWeight: 500, fontFamily: "'Geist Mono Variable', monospace", fontSize: 12.5 }}>{model.model ?? t`Non renseigné`}</th>
                <td className="gx-num" style={{ textAlign: 'right' }}>{i18n.number(model.requests)}</td>
                <td className="gx-num" style={{ textAlign: 'right', color: 'var(--gx-muted)' }}>{ms(model.averageLatencyMs)}</td>
                <td className="gx-num" style={{ textAlign: 'right' }}>{usd(model.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.byModel.length === 0 && (
          <p className="gx-note" style={{ padding: '24px 18px', margin: 0, textAlign: 'center' }}><Trans>Aucun appel enregistré pour cette période.</Trans></p>
        )}
      </section>
      <p className="gx-foot"><Trans>Les coûts sont ceux déclarés par chaque appel ; les appels sans coût connu en sont exclus.</Trans></p>
    </>
  )
}

/** Stacked daily bars (successes, then errors) on the same frame as the overview chart. */
function DailyBars({ days }: { days: Array<{ date: string; requests: number; errors: number }> }) {
  const { t, i18n } = useLingui()
  const max = scaleTop(Math.max(0, ...days.map((day) => day.requests)))
  const width = CHART.right - CHART.left
  const slot = days.length ? width / days.length : width
  const height = (value: number) => (value / max) * (CHART.bottom - CHART.top)
  const every = Math.max(1, Math.ceil(days.length / 8))
  const label = (date: string) => new Intl.DateTimeFormat(i18n.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date))
  return (
    <svg viewBox={`0 0 ${CHART.width} 230`} style={{ width: '100%', height: 250, display: 'block' }} role="img" aria-label={t`Questions par jour sur la période`}>
      {Array.from({ length: GRID_LINES + 1 }, (_, line) => {
        const y = CHART.bottom - (line / GRID_LINES) * (CHART.bottom - CHART.top)
        return (
          <g key={line}>
            <line x1={CHART.left} x2={CHART.right} y1={y} y2={y} stroke="var(--gx-line-soft)" />
            <text x="32" y={y + 4} textAnchor="end" fontSize="11" fill="var(--gx-faint)">{(line / GRID_LINES) * max}</text>
          </g>
        )
      })}
      {days.map((day, index) => {
        const x = CHART.left + index * slot + (slot * BAR_GAP) / 2
        const barWidth = slot * (1 - BAR_GAP)
        const ok = Math.max(0, day.requests - day.errors)
        return (
          <g key={day.date}>
            <title>{t`${label(day.date)} : ${day.requests} questions, ${day.errors} erreurs`}</title>
            <rect x={x} y={CHART.bottom - height(ok)} width={barWidth} height={height(ok)} rx="2" fill="var(--gx-green)" />
            <rect x={x} y={CHART.bottom - height(ok) - height(day.errors)} width={barWidth} height={height(day.errors)} rx="2" fill="var(--gx-pending)" />
            {index % every === 0 && <text x={x + barWidth / 2} y="224" textAnchor="middle" fontSize="11" fill="var(--gx-faint)">{label(day.date)}</text>}
          </g>
        )
      })}
    </svg>
  )
}
