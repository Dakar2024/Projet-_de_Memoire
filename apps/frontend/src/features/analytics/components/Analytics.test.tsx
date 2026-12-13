// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { render, screen } from '@testing-library/react'
import { mockAnalyticsReclassifications, mockGeneDetail } from '@/shared/mocks/analytics-store'
import { ReclassificationChart } from './ReclassificationChart'
import { ReviewStars } from './ReviewStars'

i18n.load('fr', {})
i18n.activate('fr')

function wrap(ui: React.ReactNode) {
  return <I18nProvider i18n={i18n}>{ui}</I18nProvider>
}

describe('Analytics components', () => {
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
    const stars = mockGeneDetail('BRCA1')?.review_stars ?? []
    render(wrap(<ReviewStars items={stars} />))
    expect(screen.getByText('Revus par experts (3–4 étoiles)')).toBeTruthy()
    expect(screen.getByText('Sans critères (0 étoile)')).toBeTruthy()
  })
})
