import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AccountSplit } from './AccountSplit'
import { LineChart } from './LineChart'

i18n.load('fr', {})
i18n.activate('fr')

const render = (node: ReactNode) => renderToStaticMarkup(<I18nProvider i18n={i18n}>{node}</I18nProvider>)

describe('LineChart', () => {
  it('keeps every value reachable in the table view, without hovering', () => {
    const html = render(
      <LineChart
        title="Activité"
        series={[
          { key: 'logins', label: 'Connexions', color: 'var(--chart-1)' },
          { key: 'questions', label: 'Questions', color: 'var(--chart-2)' },
        ]}
        rows={[
          { date: '2026-12-06', values: { logins: 3, questions: 11 } },
          { date: '2026-12-07', values: { logins: 5, questions: 17 } },
        ]}
        weekly={false}
      />,
    )
    expect(html).toContain('Voir les données')
    expect(html).toContain('<td class="px-3 py-1.5 text-right tabular-nums">17</td>')
    // The date is read in UTC: no shift to the previous day.
    expect(html).toContain('7 déc.')
  })
})

describe('AccountSplit', () => {
  it('lists each state with its count and share, never color alone', () => {
    const html = render(
      <AccountSplit
        total={4}
        parts={[
          { key: 'active', label: 'Actifs', count: 3, color: 'var(--success)' },
          { key: 'pending', label: 'En attente', count: 1, color: 'var(--warning)' },
        ]}
      />,
    )
    expect(html).toContain('Actifs')
    expect(html).toContain('75')
    expect(html).toContain('25')
  })

  it('says so when there is no account yet', () => {
    expect(render(<AccountSplit total={0} parts={[]} />)).toContain('Aucun compte')
  })
})
