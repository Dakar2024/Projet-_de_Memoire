// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { AdminActivityResponse } from '@/shared/api/contracts'
import { adminActivityQuery } from '../hooks'
import { ActivityPage } from './ActivityPage'

vi.mock('@/shared/components/LocalizedLink', () => ({
  LocalizedLink: ({ children }: { children: React.ReactNode }) => <a href="#user">{children}</a>,
}))
vi.mock('./NotificationBell', () => ({ NotificationBell: () => null }))

i18n.load('fr', {})
i18n.activate('fr')

const ACTIVITY: AdminActivityResponse = {
  periodDays: 30,
  summary: {
    totalEvents: 9,
    loginCount: 3,
    questionCount: 6,
    sessionCount: 3,
    activeUsers: 2,
    inactiveUsers: 1,
    questioningUsers: 2,
    medianSessionMinutes: 12,
  },
  items: [],
  inactiveUsers: [],
  heatmap: [{ weekday: 2, hour: 10, questions: 4 }],
  sessions: [
    {
      userId: '6f1c2a54-0b8e-4a55-9d1e-3c2b1a0f9e77',
      email: 'awa.diop@gmail.com',
      fullName: 'Awa Diop',
      startedAt: '2026-12-08T10:00:00Z',
      questions: 4,
      durationMinutes: 12,
    },
  ],
}

function renderPage() {
  const client = new QueryClient()
  client.setQueryData(adminActivityQuery(30).queryKey, ACTIVITY)
  render(
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        <ActivityPage />
      </I18nProvider>
    </QueryClientProvider>,
  )
}

afterEach(cleanup)

describe('ActivityPage', () => {
  it('shows the four figures of the mock-up and no topics card', () => {
    renderPage()
    expect(screen.getByText('Sessions')).toBeTruthy()
    expect(screen.getByText('Au moins une question')).toBeTruthy()
    expect(screen.getByText('2 questions par session')).toBeTruthy()
    expect(screen.queryByText(/sujets/i)).toBeNull()
  })

  it('tells the busiest hour when the cell is hovered', () => {
    renderPage()
    fireEvent.mouseEnter(screen.getByTitle('mardi, 10 h : 4 questions'))
    expect(screen.getByRole('status').textContent).toBe('mardi, 10 h : 4 questions')
  })

  it('lists recent sessions without a language column', () => {
    renderPage()
    const table = screen.getByRole('table')
    expect(within(table).getByText('Awa Diop')).toBeTruthy()
    expect(within(table).queryByText('Langue')).toBeNull()
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Utilisateur', 'Début', 'Questions', 'Durée',
    ])
  })
})
