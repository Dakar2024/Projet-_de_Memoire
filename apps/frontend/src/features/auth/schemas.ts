import * as z from 'zod'
import { PROFESSIONS } from '@/shared/api/contracts'

export const PASSWORD_MIN_LENGTH = 12

export const signInSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
  remember: z.boolean(),
})

export const signUpSchema = z.object({
  // Who is asking: the admin reads it in the notification e-mail before deciding.
  fullName: z.string().trim().min(2).max(255),
  profession: z.enum(PROFESSIONS),
  organization: z.string().trim().min(2).max(255),
  // Any mailbox may ask: an admin reviews every account.
  email: z.email(),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(128),
  termsAccepted: z.literal(true),
  noPatientDataPledge: z.literal(true),
})

/** Form-only shape: the confirmation never leaves the browser. */
export const signUpFormSchema = signUpSchema
  .extend({ passwordConfirm: z.string() })
  .refine((v) => v.password === v.passwordConfirm, { path: ['passwordConfirm'], message: 'mismatch' })

export const emailSchema = z.object({ email: z.email() })

/** Admin page, step 1: no "remember me", an admin session always ends with the browser. */
export const adminSignInSchema = z.object({ email: z.email(), password: z.string().min(1) })

export const adminChallengeSchema = z.object({ challenge: z.string().min(1).max(1000) })

/** Step 2: a 6-digit code from the app, or one recovery code (XXXXX-XXXXX). */
export const adminCodeSchema = adminChallengeSchema.and(
  z.union([
    z.object({ code: z.string().regex(/^\d{6}$/) }),
    z.object({ recoveryCode: z.string().min(10).max(20) }),
  ]),
)

/** `enable` the first time (the code confirms the new app), `verify` on every later sign-in. */
export const adminTotpSchema = adminCodeSchema.and(z.object({ mode: z.enum(['enable', 'verify']) }))

/** One-time link token from an e-mail (verification, reset); the backend checks it. */
export const tokenSchema = z.object({ token: z.string().min(16).max(128) })

export const resetPasswordSchema = tokenSchema.extend({
  password: z.string().min(PASSWORD_MIN_LENGTH).max(128),
})

export const resetPasswordFormSchema = resetPasswordSchema
  .extend({ passwordConfirm: z.string() })
  .refine((v) => v.password === v.passwordConfirm, { path: ['passwordConfirm'], message: 'mismatch' })

/** Same rules as AvatarRequest in apps/backend/features/auth/schemas.py: a preset id or a photo, never both. */
export const avatarSchema = z.union([
  z.object({ preset: z.string().regex(/^[a-z][a-z-]{0,39}$/) }),
  z.object({ image: z.string().startsWith('data:image/').max(3_000_000) }),
])

/** Same bounds as UpdateProfileRequest in apps/backend/features/auth/schemas.py; an empty field is left unchanged. */
export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(1).max(255),
  profession: z.enum(PROFESSIONS).optional(),
  organization: z
    .string()
    .trim()
    .max(255)
    .transform((value) => value || undefined)
    .optional(),
})

/**
 * Password strength from 0 (empty) to 4, shown as a four-segment meter.
 * Advisory only: the backend enforces the real rule (length).
 */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0
  let score = 0
  if (password.length >= PASSWORD_MIN_LENGTH) score++
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++
  if (/\d/.test(password)) score++
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 16) score++
  return Math.max(1, score) as 1 | 2 | 3 | 4
}
