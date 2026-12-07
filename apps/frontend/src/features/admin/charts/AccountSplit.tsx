import { Trans, useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'
import { ChartCard } from './ChartFrame'
import { shares } from './scale'

export type AccountPart = {
  key: string
  label: ReactNode
  count: number
  /** Account states use the status tokens, each shown with its name: never color alone. */
  color: string
  onSelect?: () => void
}

/**
 * How all accounts split by state: a thin segmented bar for the shape, the list below for the figures.
 * Each segment and row opens the matching filtered list.
 */
export function AccountSplit({ parts, total }: { parts: AccountPart[]; total: number }) {
  const { t, i18n } = useLingui()
  const ratios = shares(parts.map((part) => part.count))
  const percent = (ratio: number) => i18n.number(ratio, { style: 'percent', maximumFractionDigits: 0 })

  return (
    <ChartCard title={<Trans>Répartition des comptes</Trans>}>
      {total === 0 ? (
        <p className="py-8 text-center text-sm text-faint">
          <Trans>Aucun compte pour l’instant.</Trans>
        </p>
      ) : (
        <>
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {parts.map((part, index) =>
              part.count === 0 ? null : (
                <button
                  key={part.key}
                  type="button"
                  tabIndex={-1}
                  onClick={part.onSelect}
                  title={`${part.count} · ${percent(ratios[index])}`}
                  className="h-full min-w-1 transition-opacity hover:opacity-80"
                  style={{ width: `${ratios[index] * 100}%`, background: part.color }}
                />
              ),
            )}
          </div>
          <ul className="flex flex-col divide-y divide-border">
            {parts.map((part, index) => (
              <li key={part.key}>
                <button
                  type="button"
                  onClick={part.onSelect}
                  disabled={!part.onSelect}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-1 text-left text-sm transition-colors enabled:hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label={part.onSelect ? t`Voir la liste : ${part.count} comptes` : undefined}
                >
                  <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: part.color }} aria-hidden="true" />
                  <span className="flex-1">{part.label}</span>
                  <span className="font-semibold tabular-nums">{i18n.number(part.count)}</span>
                  <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">{percent(ratios[index])}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </ChartCard>
  )
}
