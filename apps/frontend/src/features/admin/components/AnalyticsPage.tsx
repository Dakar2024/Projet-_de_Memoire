import { useState } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { AdminPageHeading, MetricCard, PeriodSelect, TrendChart } from './AdminUi'
import { adminAnalyticsQuery, type PeriodDays } from '../hooks'

export function AnalyticsPage() {
  const { t, i18n } = useLingui()
  const [days, setDays] = useState<PeriodDays>(30)
  const { data } = useSuspenseQuery(adminAnalyticsQuery(days))
  const points = data.byDay.map((point) => ({
    date: point.date,
    primary: Math.max(0, point.requests - point.errors),
    secondary: point.errors,
  }))

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeading
        title={<Trans>Explorateur analytique</Trans>}
        description={<Trans>Indicateurs agrégés de l’assistant. Les questions et réponses ne sont jamais exposées dans ces rapports.</Trans>}
        action={<PeriodSelect value={days} onChange={setDays} />}
      />
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={t`Indicateurs de l’assistant`}>
        <MetricCard label={<Trans>Requêtes IA</Trans>} value={i18n.number(data.requests)} />
        <MetricCard label={<Trans>Taux de réussite</Trans>} value={i18n.number(data.successRate, { style: 'percent', maximumFractionDigits: 1 })} />
        <MetricCard label={<Trans>Temps de réponse moyen</Trans>} value={formatLatency(data.averageLatencyMs, i18n.locale)} />
        <MetricCard label={<Trans>Coût estimé</Trans>} value={formatUsd(data.totalCostUsd, i18n.locale)} detail={<Trans>Coût déclaré par les événements d’usage</Trans>} />
      </section>

      <TrendChart
        title={<Trans>Requêtes par jour</Trans>}
        points={points}
        primaryLabel={t`Réussies`}
        secondaryLabel={t`En erreur`}
      />

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-5 py-4">
          <h2 className="font-semibold"><Trans>Utilisation par modèle</Trans></h2>
        </div>
        {data.byModel.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground"><Trans>Aucun appel enregistré pour cette période.</Trans></p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Modèle</Trans></th>
                  <th scope="col" className="px-5 py-3 text-right font-medium"><Trans>Requêtes</Trans></th>
                  <th scope="col" className="px-5 py-3 text-right font-medium"><Trans>Latence moyenne</Trans></th>
                  <th scope="col" className="px-5 py-3 text-right font-medium"><Trans>Coût estimé</Trans></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.byModel.map((model) => (
                  <tr key={model.model ?? 'unknown'}>
                    <td className="px-5 py-3.5 font-medium">{model.model ?? t`Non renseigné`}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{i18n.number(model.requests)}</td>
                    <td className="px-5 py-3.5 text-right text-muted-foreground">{formatLatency(model.averageLatencyMs, i18n.locale)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{formatUsd(model.costUsd, i18n.locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="text-xs leading-relaxed text-faint">
        <Trans>Les montants sont des estimations fondées sur les événements d’usage enregistrés ; les valeurs absentes sont exclues des agrégats de coûts.</Trans>
      </p>
    </div>
  )
}

function formatLatency(value: number | null, locale: string): string {
  if (value === null) return '—'
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)} ms`
}

function formatUsd(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value)
}
