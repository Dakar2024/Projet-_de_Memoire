import { describe, expect, it } from 'vitest'
import { postSignInRedirect, safeRedirect } from './redirect'

const FALLBACK = '/fr/assistant'

describe('safeRedirect', () => {
  it.each([
    ['/fr/assistant/abc?x=1#top', '/fr/assistant/abc?x=1#top'],
    ['/en/explorer?panel=brca', '/en/explorer?panel=brca'],
  ])('keeps the in-app path %s', (target, expected) => {
    expect(safeRedirect(target, FALLBACK)).toBe(expected)
  })

  describe('postSignInRedirect', () => {
    it('sends an administrator to the admin area by default', () => {
      expect(postSignInRedirect(undefined, 'fr', 'admin')).toBe('/fr/admin/dashboard')
    })

    it('keeps an administrator out of the assistant, including explicit redirects', () => {
      expect(postSignInRedirect('/fr/assistant/123', 'fr', 'admin')).toBe('/fr/admin/dashboard')
    })

    it('keeps a regular user out of the admin area', () => {
      expect(postSignInRedirect('/fr/admin/users', 'fr', 'user')).toBe('/fr/assistant')
    })

    it('preserves same-role in-app destinations', () => {
      expect(postSignInRedirect('/fr/admin/users', 'fr', 'admin')).toBe('/fr/admin/users')
      expect(postSignInRedirect('/fr/assistant/123', 'fr', 'user')).toBe('/fr/assistant/123')
    })
  })

  it.each([
    [undefined],
    [42],
    [''],
    ['https://evil.example/fr/assistant'],
    ['//evil.example/fr'],
    ['/\\evil.example'],
    ['/fr/assistant\u0000'],
    ['javascript:alert(1)'],
    ['fr/assistant'],
    ['/fr/sign-in'],
    ['/en/pending?reason=pending_email'],
    ['/fr/onboarding'],
    ['/fr/verify-email?token=abc'],
    ['/fr/reset-password?token=abc'],
  ])('falls back for %j', (target) => {
    expect(safeRedirect(target, FALLBACK)).toBe(FALLBACK)
  })
})
