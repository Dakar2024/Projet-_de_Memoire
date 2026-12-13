import { describe, expect, it } from 'vitest'
import { afterEach, vi } from 'vitest'
import {
  DEMO_ADMIN_CODE,
  mockAdminStart,
  mockAdminVerify,
  mockAccessRequests,
  mockAdminDashboard,
  mockAdminGetUser,
  mockAdminGetSettings,
  mockAdminListUsers,
  mockAdminSaveSettings,
  mockAdminSetUserStatus,
  mockDecide,
  mockDomainAccounts,
  mockGetAvatar,
  mockSetAvatar,
  mockSuspendDomain,
  mockForgotPassword,
  mockResetPassword,
  mockSignIn,
  mockSignOut,
  mockSignUp,
  mockUserForToken,
  mockVerifyEmail,
} from './auth-store'

const request = {
  password: 'Abcdefghijk1!',
  noPatientDataPledge: true as const,
  termsAccepted: true as const,
}

describe('mock auth store', () => {
  it('opens and closes a session for an active account', () => {
    const result = mockSignIn({ email: 'DEMO@genomica.local ', password: 'genomica-demo-2026', remember: false })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(mockUserForToken(result.value.token)?.email).toBe('demo@genomica.local')
    mockSignOut(result.value.token)
    expect(mockUserForToken(result.value.token)).toBeNull()
  })

  it('does not tell a wrong password from an unknown address', () => {
    expect(mockSignIn({ email: 'demo@genomica.local', password: 'nope', remember: false })).toEqual({
      ok: false,
      code: 'invalid_credentials',
    })
    expect(mockSignIn({ email: 'nobody@x.org', password: 'nope', remember: false })).toEqual({
      ok: false,
      code: 'invalid_credentials',
    })
  })

  it('keeps a new account out until an admin approves it', () => {
    const email = 'new.user@labo-exemple.fr'
    expect(mockSignUp({ ...request, email }).ok).toBe(true)
    expect(mockSignIn({ email, password: request.password, remember: false })).toEqual({
      ok: false,
      code: 'account_pending_review',
    })
  })

  it('answers the same way when the address is already registered', () => {
    expect(mockSignUp({ ...request, email: 'demo@genomica.local' })).toEqual({ ok: true, value: null })
  })

  it('walks the account lifecycle like the backend', () => {
    const email = 'awa.diop@chu-fann.sn'
    const printed = linksPrinted()
    mockSignUp({ ...request, email })
    // The form is the request: straight into the admin queue, no link for the applicant yet.
    expect(printed.some((line) => line.includes('verify-email'))).toBe(false)
    const pending = mockAccessRequests().find((r) => r.email === email)
    expect(pending?.fullName).toBe('') // the name is set by the user from the profile, after approval

    expect(mockDecide(pending!.id, 'approve')).toEqual({ ok: true, value: null })
    expect(mockDecide(pending!.id, 'reject')).toEqual({ ok: false, code: 'invalid_transition' })
    // Approved: the account opens with the link of the approval e-mail.
    expect(mockSignIn({ email, password: request.password, remember: false })).toEqual({
      ok: false,
      code: 'account_pending_activation',
    })
    expect(mockVerifyEmail(lastToken(printed, 'verify-email'))).toEqual({ ok: true, value: 'active' })
    expect(mockSignIn({ email, password: request.password, remember: false }).ok).toBe(true)
  })

  it('uses an activation link only once', () => {
    const printed = linksPrinted()
    mockSignUp({ ...request, email: 'once@labo-exemple.fr' })
    const pending = mockAccessRequests().find((r) => r.email === 'once@labo-exemple.fr')
    mockDecide(pending!.id, 'approve')
    const token = lastToken(printed, 'verify-email')
    expect(mockVerifyEmail(token).ok).toBe(true)
    expect(mockVerifyEmail(token)).toEqual({ ok: false, code: 'invalid_token' })
  })

  it('resets a password and closes the open sessions', () => {
    const printed = linksPrinted()
    const session = mockSignIn({ email: 'demo@genomica.local', password: 'genomica-demo-2026', remember: false })
    mockForgotPassword('demo@genomica.local')
    const token = lastToken(printed, 'reset-password')
    expect(mockResetPassword(token, 'another-long-password')).toEqual({ ok: true, value: null })
    if (session.ok) expect(mockUserForToken(session.value.token)).toBeNull()
    expect(mockSignIn({ email: 'demo@genomica.local', password: 'another-long-password', remember: false }).ok).toBe(true)
    mockForgotPassword('demo@genomica.local')
    mockResetPassword(lastToken(printed, 'reset-password'), 'genomica-demo-2026')
  })

  it('filters admin user lists and enforces suspension transitions', () => {
    const result = mockAdminListUsers({ query: 'inactif@genomica.local', status: 'inactive', limit: 10, offset: 0 })
    expect(result.total).toBe(1)
    const account = result.items[0]
    if (!account) throw new Error('Expected the seeded inactive account')
    expect(account.id).toBe('u-inactive')

    expect(mockAdminSetUserStatus('u-admin', 'suspend', 'u-admin')).toEqual({
      ok: false,
      code: 'last_admin',
    })
    expect(mockAdminSetUserStatus(account.id, 'suspend', 'u-admin')).toEqual({ ok: true, value: null })
    expect(mockSignIn({ email: account.email, password: 'genomica-demo-2026', remember: false })).toEqual({
      ok: false,
      code: 'account_suspended',
    })
    expect(mockAdminSetUserStatus(account.id, 'activate', 'u-admin')).toEqual({ ok: true, value: null })
    const signedIn = mockSignIn({ email: account.email, password: 'genomica-demo-2026', remember: false })
    if (!signedIn.ok) throw new Error('Expected the reactivated account to sign in')
    mockSignOut(signedIn.value.token)
    expect(mockAdminGetUser(account.id)?.status).toBe('active')
  })

  it('applies registration settings in the mock admin workflow', () => {
    const current = mockAdminGetSettings()
    const { updatedAt: _updatedAt, updatedBy: _updatedBy, ...original } = current
    try {
      mockAdminSaveSettings({ ...original, registrationMode: 'invite_only' }, 'u-admin')
      expect(mockSignUp({ ...request, email: 'closed@example.org' })).toEqual({
        ok: false,
        code: 'registration_closed',
      })

      mockAdminSaveSettings({
        ...original,
        registrationMode: 'open_domains',
        allowedEmailDomains: ['open.example.org'],
      }, 'u-admin')
      const email = `auto.${crypto.randomUUID()}@open.example.org`
      const printed = linksPrinted()
      expect(mockSignUp({ ...request, email }).ok).toBe(true)
      expect(mockVerifyEmail(lastToken(printed, 'verify-email'))).toEqual({ ok: true, value: 'active' })
      const session = mockSignIn({ email, password: request.password, remember: false })
      if (!session.ok) throw new Error('Expected the listed domain to open the account at once')
      expect(mockUserForToken(session.value.token)?.status).toBe('active')
      mockSignOut(session.value.token)
    } finally {
      mockAdminSaveSettings(original, 'u-admin')
    }
  })

  it('adjusts active and inactive counts to the selected dashboard period', () => {
    const thirtyDays = mockAdminDashboard(30)
    const ninetyDays = mockAdminDashboard(90)

    expect(thirtyDays.periodDays).toBe(30)
    expect(thirtyDays.activeWithinDays).toBe(30)
    expect(ninetyDays.activeWithinDays).toBe(90)
    expect(ninetyDays.users.active).toBeGreaterThanOrEqual(thirtyDays.users.active)
    expect(ninetyDays.users.inactive).toBeLessThanOrEqual(thirtyDays.users.inactive)
  })

  it('keeps the accounts of a closed personal domain until the admin suspends them', () => {
    const original = mockAdminGetSettings()
    const email = `tester.${crypto.randomUUID()}@gmail.com`
    const domain = 'gmail.com'
    try {
      mockAdminSaveSettings({ ...original, allowedEmailDomains: [domain] }, 'u-admin')
      const printed = linksPrinted()
      mockSignUp({ ...request, email })
      const id = mockAccessRequests().find((r) => r.email === email)!.id
      mockDecide(id, 'approve')
      mockVerifyEmail(lastToken(printed, 'verify-email'))
      const listed = mockAdminListUsers({ query: email, mailbox: 'personal', limit: 5, offset: 0 }).items
      expect(listed.map((user) => user.personalEmail)).toEqual([true])

      expect(mockSuspendDomain(domain, 'u-admin')).toEqual({ ok: false, code: 'domain_still_allowed' })
      mockAdminSaveSettings({ ...original, allowedEmailDomains: [] }, 'u-admin')
      expect(mockDomainAccounts(domain).active).toBeGreaterThanOrEqual(1)
      expect(mockSignIn({ email, password: request.password, remember: false }).ok).toBe(true) // still works

      const result = mockSuspendDomain(domain, 'u-admin')
      expect(result.ok && result.value).toBeGreaterThanOrEqual(1)
      expect(mockSignIn({ email, password: request.password, remember: false })).toEqual({
        ok: false,
        code: 'account_suspended',
      })
      expect(mockSuspendDomain('chu-fann.sn', 'u-admin')).toEqual({ ok: false, code: 'validation_error' })
    } finally {
      mockAdminSaveSettings(original, 'u-admin')
    }
  })

  it('stores the avatar for the signed-in user only', () => {
    expect(mockSetAvatar(undefined, { preset: 'dna' })).toEqual({ ok: false, code: 'forbidden' })
    const session = mockSignIn({ email: 'demo@genomica.local', password: 'genomica-demo-2026', remember: false })
    if (!session.ok) throw new Error('Expected the demo account to sign in')
    expect(mockSetAvatar(session.value.token, { preset: 'dna' })).toEqual({ ok: true, value: 'dna' })
    expect(mockGetAvatar(session.value.token)).toBe('dna')
    mockSignOut(session.value.token)
  })
})

afterEach(() => vi.restoreAllMocks())

/** The mock prints the links the backend would e-mail; capture them. */
function linksPrinted(): string[] {
  const lines: string[] = []
  vi.spyOn(console, 'info').mockImplementation((line: string) => void lines.push(line))
  return lines
}

function lastToken(lines: string[], page: string): string {
  const line = lines.filter((l) => l.includes(`/${page}?token=`)).at(-1)
  return line?.split('token=')[1] ?? ''
}

describe('admin sign-in', () => {
  const admin = { email: 'admin@genomica.local', password: 'genomica-demo-2026' }

  it('refuses the admin on the user page', () => {
    expect(mockSignIn({ ...admin, remember: false })).toEqual({ ok: false, code: 'admin_sign_in_required' })
  })

  it('opens a session only after the second factor', () => {
    const start = mockAdminStart(admin)
    if (!start.ok) throw new Error('admin password refused')
    expect(start.value.step).toBe('verify')
    expect(mockAdminVerify(start.value.challenge, '000000')).toEqual({ ok: false, code: 'invalid_mfa_code' })
    const session = mockAdminVerify(start.value.challenge, DEMO_ADMIN_CODE)
    expect(session.ok && mockUserForToken(session.value.token)?.role).toBe('admin')
  })

  it('answers a regular account like a wrong password', () => {
    expect(mockAdminStart({ email: 'demandeur@genomica.local', password: 'genomica-demo-2026' })).toEqual({
      ok: false,
      code: 'invalid_credentials',
    })
  })
})
