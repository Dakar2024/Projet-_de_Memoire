// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { AdminSettings } from '@/shared/api/contracts'
import { adminSettingsQuery } from '../hooks'
import { AdminSettingsPage } from './AdminSettings'

i18n.load('fr', {})
i18n.activate('fr')

const SETTINGS: AdminSettings = {
  registrationMode: 'admin_review',
  defaultDailyQuota: 20,
  monthlyBudgetUsd: 50,
  conversationRetentionDays: null,
  updatedAt: null,
  updatedBy: null,
}

function renderPage(settings: AdminSettings = SETTINGS) {
  const client = new QueryClient()
  client.setQueryData(adminSettingsQuery.queryKey, settings)
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        <AdminSettingsPage />
      </I18nProvider>
    </QueryClientProvider>,
  )
}

afterEach(cleanup)

describe('AdminSettingsPage', () => {
  it('shows one panel of real settings, with no e-mail domain list', () => {
    renderPage()
    for (const title of ['Accès', 'Sécurité', 'Assistant', 'Données']) {
      expect(screen.getByRole('heading', { name: title })).toBeTruthy()
    }
    expect(screen.queryByText(/domaine/i)).toBeNull()
    expect(screen.queryByText(/bannière/i)).toBeNull()
    expect(screen.queryByText('Modifications non enregistrées')).toBeNull()
  })

  it('maps the requests switch to the registration mode and offers to save or cancel', () => {
    renderPage()
    const requests = screen.getByRole('switch', { name: 'Accepter de nouvelles demandes' })
    expect(requests.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(requests)
    expect(requests.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('Modifications non enregistrées')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(requests.getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByText('Modifications non enregistrées')).toBeNull()
  })

  it('locks the administrator second factor on', () => {
    renderPage({ ...SETTINGS, registrationMode: 'invite_only' })
    const mfa = screen.getByRole('switch', { name: 'Double authentification de l’administrateur' })
    expect(mfa.getAttribute('aria-checked')).toBe('true')
    expect((mfa as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('switch', { name: 'Accepter de nouvelles demandes' }).getAttribute('aria-checked')).toBe('false')
  })
})
