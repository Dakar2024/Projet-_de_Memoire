import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AVATARS, ProfileAvatar } from './ProfileSettings'

i18n.load('fr', {})
i18n.activate('fr')

describe('Medical avatars & ProfileAvatar', () => {
  it('provides a rich set of unique medical avatars', () => {
    const ids = AVATARS.map((item) => item.id)
    expect(AVATARS.length).toBeGreaterThanOrEqual(30)
    expect(new Set(ids).size).toBe(AVATARS.length)
  })

  it('renders initials fallback, selected medical avatar, and uploaded image', () => {
    const fallbackHtml = renderToStaticMarkup(
      <I18nProvider i18n={i18n}>
        <ProfileAvatar avatar={null} fallback="FA" />
      </I18nProvider>,
    )
    expect(fallbackHtml).toContain('FA')

    const medicalHtml = renderToStaticMarkup(
      <I18nProvider i18n={i18n}>
        <ProfileAvatar avatar="dna" fallback="FA" />
      </I18nProvider>,
    )
    expect(medicalHtml).toContain('<svg')
    expect(medicalHtml).toContain('background-color:#cf5b57')

    const imageHtml = renderToStaticMarkup(
      <I18nProvider i18n={i18n}>
        <ProfileAvatar avatar="data:image/png;base64,AAA" fallback="FA" />
      </I18nProvider>,
    )
    expect(imageHtml).toContain('<img')
  })
})
