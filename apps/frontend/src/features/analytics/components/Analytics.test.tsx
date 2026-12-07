// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { mockAnalyticsOverview, mockAnalyticsReclassifications, mockAnalyticsReviewStatus } from '@/shared/mocks/analytics-store'
import { KpiCards } from './KpiCards'
import { ReclassificationChart } from './ReclassificationChart'
import { ReviewStars } from './ReviewStars'

i18n.load('fr', {})
i18n.activate('fr')

function wrap(ui: React.ReactNode) {
  return <I18nProvider i18n={i18n}>{ui}</I18nProvider>
}

describe('Analytics components', () => {
  it('renders KPI cards, disclaimer, skeleton, and error retry', () => {
    const onRetry = vi.fn()
    const { rerender } = render(wrap(<KpiCards isPending isError={false} onRetry={onRetry} />))
    expect(screen.getByLabelText('Chargement des indicateurs')).toBeTruthy()

    rerender(wrap(<KpiCards isPending={false} isError onRetry={onRetry} />))
    const retryButton = screen.getByRole('button', { name: /Réessayer/i })
    fireEvent.click(retryButton)
    expect(onRetry).toHaveBeenCalledTimes(1)

    const overview = mockAnalyticsOverview(undefined, '2026-10')
    rerender(wrap(<KpiCards data={overview} isPending={false} isError={false} onRetry={onRetry} />))
    expect(screen.getByText(/Données issues de ClinVar/)).toBeTruthy()
  })

  it('renders empty message for reclassifications', () => {
    render(
      wrap(
        <ReclassificationChart
          data={mockAnalyticsReclassifications()}
          isPending={false}
          isError={false}
          onRetry={() => {}}
        />,
      ),
    )
    expect(screen.getByText('Disponible à partir de la prochaine archive mensuelle')).toBeTruthy()
  })

  it('renders review stars highlights', () => {
    const stars = mockAnalyticsReviewStatus()
    render(wrap(<ReviewStars items={stars.items} />))
    expect(screen.getByText('Revus par experts (3–4 étoiles)')).toBeTruthy()
    expect(screen.getByText('Sans critères (0 étoile)')).toBeTruthy()
  })
})
