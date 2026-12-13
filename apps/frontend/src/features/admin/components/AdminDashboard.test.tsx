import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ActivityStatusLabel } from './AdminDashboard'

i18n.load('fr', {})
i18n.activate('fr')

function renderLabel(days: 1 | 7 | 30 | 90 | 365, variant: 'active' | 'inactive') {
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <ActivityStatusLabel days={days} variant={variant} />
    </I18nProvider>,
  )
}

describe('ActivityStatusLabel', () => {
  it('shows the blinking dot and "maintenant" labels when days is 1', () => {
    const activeHtml = renderLabel(1, 'active')
    const inactiveHtml = renderLabel(1, 'inactive')

    expect(activeHtml).toContain('animate-pulse')
    expect(activeHtml).toContain('Actif maintenant')
    expect(inactiveHtml).toContain('animate-pulse')
    expect(inactiveHtml).toContain('Inactif maintenant')
  })

  it('removes the blinking dot and shows the selected period for 7, 30, 90, and 365 days', () => {
    for (const days of [7, 30, 90] as const) {
      const activeHtml = renderLabel(days, 'active')
      const inactiveHtml = renderLabel(days, 'inactive')

      expect(activeHtml).not.toContain('animate-pulse')
      expect(activeHtml).toContain(`Actifs · ${days} jours`)
      expect(inactiveHtml).not.toContain('animate-pulse')
      expect(inactiveHtml).toContain(`Inactifs · ${days} jours`)
    }

    const activeYear = renderLabel(365, 'active')
    const inactiveYear = renderLabel(365, 'inactive')
    expect(activeYear).not.toContain('animate-pulse')
    expect(activeYear).toContain('Actifs · 12 mois')
    expect(inactiveYear).not.toContain('animate-pulse')
    expect(inactiveYear).toContain('Inactifs · 12 mois')
  })
})
