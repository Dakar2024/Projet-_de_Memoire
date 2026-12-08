import { createServerFn } from '@tanstack/react-start'
import { deleteCookie, getCookie, setCookie } from '@tanstack/react-start/server'
import type { AdminChallenge, AdminEnrolment, AdminSession, ApiErrorCode, User, VerifyEmailOutcome } from '@/shared/api/contracts'
import { USE_MOCKS, backendFetch, errorCode } from '@/shared/api/backend'
import {
  mockAdminStart,
  mockAdminVerify,
  mockForgotPassword,
  mockGetAvatar,
  mockRemoveAvatar,
  mockSetAvatar,
  mockResendVerification,
  mockResetPassword,
  mockSignIn,
  mockSignOut,
  mockSignUp,
  mockUpdateProfile,
  mockUserForToken,
  mockVerifyEmail,
} from '@/shared/mocks/auth-store'
import {
  adminChallengeSchema,
  adminSignInSchema,
  adminTotpSchema,
  avatarSchema,
  emailSchema,
  profileUpdateSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  tokenSchema,
} from './schemas'

/**
 * Auth goes through server functions rather than browser calls: the route guard runs during SSR
 * too, and only the server can read the httpOnly session cookie on the incoming request.
 */

export type AuthResult = { ok: true } | { ok: false; code: ApiErrorCode }

export const MOCK_COOKIE = 'genomica_mock_session'

export const getSessionFn = createServerFn({ method: 'GET' }).handler(async (): Promise<User | null> => {
  if (USE_MOCKS) return mockUserForToken(getCookie(MOCK_COOKIE))
  const response = await backendFetch('/api/auth/me', { method: 'GET' })
  if (response.status === 401) return null
  if (!response.ok) throw new Error(`auth/me: ${response.status}`)
  return (await response.json()) as User
})

export const signInFn = createServerFn({ method: 'POST' })
  .inputValidator(signInSchema)
  .handler(async ({ data }): Promise<AuthResult> => {
    if (USE_MOCKS) {
      const result = mockSignIn(data)
      if (!result.ok) return result
      setCookie(MOCK_COOKIE, result.value.token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: import.meta.env.PROD,
        ...(data.remember ? { maxAge: 60 * 60 * 24 * 30 } : {}),
      })
      return { ok: true }
    }
    const response = await backendFetch('/api/auth/login', { method: 'POST', json: data })
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

export const signUpFn = createServerFn({ method: 'POST' })
  .inputValidator(signUpSchema)
  .handler(async ({ data }): Promise<AuthResult> => {
    if (USE_MOCKS) {
      const result = mockSignUp(data)
      return result.ok ? { ok: true } : result
    }
    const response = await backendFetch('/api/auth/register', { method: 'POST', json: data })
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

export const signOutFn = createServerFn({ method: 'POST' }).handler(async (): Promise<void> => {
  if (USE_MOCKS) {
    mockSignOut(getCookie(MOCK_COOKIE))
    deleteCookie(MOCK_COOKIE, { path: '/' })
    return
  }
  await backendFetch('/api/auth/logout', { method: 'DELETE' })
})

export const forgotPasswordFn = createServerFn({ method: 'POST' })
  .inputValidator(emailSchema)
  .handler(async ({ data }): Promise<AuthResult> => {
    // Neutral answer in both modes: never reveal whether an account exists.
    if (USE_MOCKS) mockForgotPassword(data.email)
    else await backendFetch('/api/auth/forgot-password', { method: 'POST', json: data })
    return { ok: true }
  })

export const resendVerificationFn = createServerFn({ method: 'POST' })
  .inputValidator(emailSchema)
  .handler(async ({ data }): Promise<AuthResult> => {
    if (USE_MOCKS) {
      mockResendVerification(data.email)
      return { ok: true }
    }
    const response = await backendFetch('/api/auth/resend-verification', { method: 'POST', json: data })
    // Neutral, except a rate limit: the user should know to wait.
    return response.status === 429 ? { ok: false, code: 'rate_limited' } : { ok: true }
  })

export type VerifyEmailResult = { ok: true; status: VerifyEmailOutcome } | { ok: false; code: ApiErrorCode }

/** Consumes the link from the verification e-mail: the request then goes to the admin, or the account opens. */
export const verifyEmailFn = createServerFn({ method: 'POST' })
  .inputValidator(tokenSchema)
  .handler(async ({ data }): Promise<VerifyEmailResult> => {
    if (USE_MOCKS) {
      const result = mockVerifyEmail(data.token)
      return result.ok ? { ok: true, status: result.value } : result
    }
    const response = await backendFetch('/api/auth/verify-email', { method: 'POST', json: data })
    if (!response.ok) return { ok: false, code: await errorCode(response) }
    const body = (await response.json()) as { status: VerifyEmailOutcome }
    return { ok: true, status: body.status }
  })

export const resetPasswordFn = createServerFn({ method: 'POST' })
  .inputValidator(resetPasswordSchema)
  .handler(async ({ data }): Promise<AuthResult> => {
    if (USE_MOCKS) {
      const result = mockResetPassword(data.token, data.password)
      return result.ok ? { ok: true } : result
    }
    const response = await backendFetch('/api/auth/reset-password', { method: 'POST', json: data })
    return response.ok ? { ok: true } : { ok: false, code: await errorCode(response) }
  })

export type ProfileUpdateResult = { ok: true; user: User } | { ok: false; code: ApiErrorCode }

export const updateProfileFn = createServerFn({ method: 'POST' })
  .inputValidator(profileUpdateSchema)
  .handler(async ({ data }): Promise<ProfileUpdateResult> => {
    if (USE_MOCKS) {
      const result = mockUpdateProfile(getCookie(MOCK_COOKIE), data)
      return result.ok ? { ok: true, user: result.value } : result
    }
    const response = await backendFetch('/api/auth/me', { method: 'PATCH', json: data })
    if (!response.ok) return { ok: false, code: await errorCode(response) }
    return { ok: true, user: (await response.json()) as User }
  })

export type AvatarResult = { ok: true; avatar: string | null } | { ok: false; code: ApiErrorCode }

/** The user's own picture: a preset icon id, a photo data URL, or null. */
export const getAvatarFn = createServerFn({ method: 'GET' }).handler(async (): Promise<string | null> => {
  if (USE_MOCKS) return mockGetAvatar(getCookie(MOCK_COOKIE))
  const response = await backendFetch('/api/auth/me/avatar', { method: 'GET' })
  if (!response.ok) throw new Error(`me/avatar: ${response.status}`)
  return ((await response.json()) as { avatar: string | null }).avatar
})

/** Stores a preset or a photo; the backend re-encodes the photo (256 px WebP, metadata dropped). */
export const setAvatarFn = createServerFn({ method: 'POST' })
  .inputValidator(avatarSchema)
  .handler(async ({ data }): Promise<AvatarResult> => {
    if (USE_MOCKS) {
      const result = mockSetAvatar(getCookie(MOCK_COOKIE), data)
      return result.ok ? { ok: true, avatar: result.value } : result
    }
    const response = await backendFetch('/api/auth/me/avatar', { method: 'PUT', json: data })
    if (!response.ok) return { ok: false, code: await errorCode(response) }
    return { ok: true, avatar: ((await response.json()) as { avatar: string | null }).avatar }
  })

export const removeAvatarFn = createServerFn({ method: 'POST' }).handler(async (): Promise<AvatarResult> => {
  if (USE_MOCKS) {
    const result = mockRemoveAvatar(getCookie(MOCK_COOKIE))
    return result.ok ? { ok: true, avatar: null } : result
  }
  const response = await backendFetch('/api/auth/me/avatar', { method: 'DELETE' })
  return response.ok ? { ok: true, avatar: null } : { ok: false, code: await errorCode(response) }
})

// ── Admin page: password, then the authenticator code (features/auth/admin_sign_in.py) ──

export type AdminResult<T> = { ok: true; value: T } | { ok: false; code: ApiErrorCode }

async function adminCall<T>(path: string, json: unknown): Promise<AdminResult<T>> {
  const response = await backendFetch(path, { method: 'POST', json })
  return response.ok ? { ok: true, value: (await response.json()) as T } : { ok: false, code: await errorCode(response) }
}

export const adminSignInFn = createServerFn({ method: 'POST' })
  .inputValidator(adminSignInSchema)
  .handler(async ({ data }): Promise<AdminResult<AdminChallenge>> => {
    if (USE_MOCKS) return mockAdminStart(data)
    return adminCall('/api/auth/admin/login', data)
  })

export const adminTotpSetupFn = createServerFn({ method: 'POST' })
  .inputValidator(adminChallengeSchema)
  .handler(async ({ data }): Promise<AdminResult<AdminEnrolment>> => {
    if (USE_MOCKS) return { ok: false, code: 'unavailable' }
    return adminCall('/api/auth/admin/totp/setup', data)
  })

export const adminTotpFn = createServerFn({ method: 'POST' })
  .inputValidator(adminTotpSchema)
  .handler(async ({ data }): Promise<AdminResult<AdminSession>> => {
    const { mode, ...body } = data
    if (USE_MOCKS) {
      const result = mockAdminVerify(body.challenge, 'code' in body ? body.code : '')
      if (!result.ok) return result
      setCookie(MOCK_COOKIE, result.value.token, { httpOnly: true, sameSite: 'lax', path: '/', secure: import.meta.env.PROD })
      return { ok: true, value: result.value.session }
    }
    return adminCall(`/api/auth/admin/totp/${mode}`, body)
  })
