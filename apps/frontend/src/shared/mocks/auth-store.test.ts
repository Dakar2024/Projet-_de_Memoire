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
  mockGetAvatar,
  mockSetAvatar,
  mockForgotPassword,
  mockResetPassword,
  mockSignIn,
  mockSignOut,
  mockSignUp,
  mockUserForToken,
  mockVerifyEmail,
} from './auth-store'

const request = {
  fullName: 'Awa Diop',
  profession: 'medical_biologist' as const,
  organization: 'CHU de Fann',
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
    expect(pending?.fullName).toBe('Awa Diop') // the admin sees who is asking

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
    expect(account.id).toBe('00000000-0000-4000-8000-000000000005')

    expect(mockAdminSetUserStatus('00000000-0000-4000-8000-000000000002', 'suspend', '00000000-0000-4000-8000-000000000002')).toEqual({
      ok: false,
      code: 'last_admin',
    })
    expect(mockAdminSetUserStatus(account.id, 'suspend', '00000000-0000-4000-8000-000000000002')).toEqual({ ok: true, value: null })
    expect(mockSignIn({ email: account.email, password: 'genomica-demo-2026', remember: false })).toEqual({
      ok: false,
      code: 'account_suspended',
    })
    expect(mockAdminSetUserStatus(account.id, 'activate', '00000000-0000-4000-8000-000000000002')).toEqual({ ok: true, value: null })
    const signedIn = mockSignIn({ email: account.email, password: 'genomica-demo-2026', remember: false })
    if (!signedIn.ok) throw new Error('Expected the reactivated account to sign in')
    mockSignOut(signedIn.value.token)
    expect(mockAdminGetUser(account.id)?.status).toBe('active')
  })

  it('applies registration settings in the mock admin workflow', () => {
    const current = mockAdminGetSettings()
    const { updatedAt: _updatedAt, updatedBy: _updatedBy, ...original } = current
    try {
      mockAdminSaveSettings({ ...original, registrationMode: 'invite_only' }, '00000000-0000-4000-8000-000000000002')
      expect(mockSignUp({ ...request, email: 'closed@example.org' })).toEqual({
        ok: false,
        code: 'registration_closed',
      })

    } finally {
      mockAdminSaveSettings(original, '00000000-0000-4000-8000-000000000002')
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

  it('accepts any mailbox and leaves every request to the admin', () => {
    const email = `tester.${crypto.randomUUID()}@gmail.com`
    expect(mockSignUp({ ...request, email }).ok).toBe(true)
    expect(mockAccessRequests().some((r) => r.email === email)).toBe(true)
  })

  it('keeps the admin out of user lists and counters', () => {
    const listed = mockAdminListUsers({ query: '', limit: 100, offset: 0 }).items
    expect(listed.every((user) => user.role === 'user')).toBe(true)
    const counts = mockAdminDashboard(30).users
    expect(counts.total).toBe(listed.length)
    expect(counts.online + counts.offline).toBe(listed.filter((user) => user.accountStatus === 'active').length)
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
