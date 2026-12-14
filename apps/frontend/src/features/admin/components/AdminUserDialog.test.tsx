// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { AdminUserDetails } from '@/shared/api/contracts'
import { adminUserQuery } from '../hooks'
import { AdminUserDialog } from './AdminUserDetails'

i18n.load('fr', {})
i18n.activate('fr')

const USER: AdminUserDetails = {
  id: '6f1c2a54-0b8e-4a55-9d1e-3c2b1a0f9e77',
  email: 'awa.diop@gmail.com',
  fullName: 'Awa Diop',
  role: 'user',
  status: 'active',
  accountStatus: 'active',
  profession: null,
  organization: 'CHU de Fann',
  createdAt: '2026-11-02T09:00:00Z',
  lastLoginAt: '2026-12-13T08:00:00Z',
  lastActivityAt: '2026-12-13T08:30:00Z',
  online: true,
  loginCount: 12,
  recentQuestionCount: 9,
  dailyQuotaOverride: null,
  intendedUse: null,
  emailVerifiedAt: '2026-11-02T09:05:00Z',
  approvedAt: '2026-11-02T10:00:00Z',
  approvedBy: null,
  rejectionReason: null,
  avatar: null,
}

function renderDialog(user: AdminUserDetails, onClose = vi.fn()) {
  const client = new QueryClient()
  client.setQueryData(adminUserQuery(user.id).queryKey, user)
  render(
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        <AdminUserDialog userId={user.id} onClose={onClose} />
      </I18nProvider>
    </QueryClientProvider>,
  )
  return onClose
}

afterEach(cleanup)

describe('AdminUserDialog', () => {
  it('opens the account as a titled window with presence, and no personal-address badge', () => {
    renderDialog(USER)
    expect(screen.getByRole('dialog', { name: 'Awa Diop' })).toBeTruthy()
    expect(screen.getByText('En ligne')).toBeTruthy()
    expect(screen.queryByText('Adresse personnelle')).toBeNull()
  })

  it('closes from its close button', () => {
    const onClose = renderDialog({ ...USER, online: false })
    expect(screen.getByText('Hors ligne')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer la fiche' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
