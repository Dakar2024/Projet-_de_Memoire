import { describe, expect, it } from 'vitest'
import {
  passwordStrength,
  avatarSchema,
  profileUpdateSchema,
  resetPasswordFormSchema,
  signUpFormSchema,
  signUpSchema,
} from './schemas'

describe('passwordStrength', () => {
  it.each([
    ['', 0],
    ['abc', 1],
    ['abcdefghijkl', 1],
    ['Abcdefghijkl', 2],
    ['Abcdefghijk1', 3],
    ['Abcdefghijk1!', 4],
    ['abcdefghijklmnop', 2],
  ])('scores %j as %i', (password, expected) => {
    expect(passwordStrength(password)).toBe(expected)
  })
})

describe('signUpFormSchema', () => {
  const valid = {
    fullName: 'Awa Diop',
    profession: 'medical_biologist',
    organization: 'CHU de Fann',
    email: 'a.diop@chu-exemple.fr',
    password: 'Abcdefghijk1!',
    passwordConfirm: 'Abcdefghijk1!',
    termsAccepted: true,
    noPatientDataPledge: true,
  }
  const failingFields = (input: object) =>
    signUpFormSchema.safeParse(input).error?.issues.map((i) => String(i.path[0])).sort() ?? []

  it('accepts a complete request', () => {
    expect(signUpFormSchema.safeParse(valid).success).toBe(true)
  })

  it('accepts personal mailboxes: an admin reviews every account', () => {
    expect(failingFields({ ...valid, email: 'a.diop@gmail.com' })).toEqual([])
  })

  it('requires the confirmation to match', () => {
    expect(failingFields({ ...valid, passwordConfirm: 'Abcdefghijk1?' })).toEqual(['passwordConfirm'])
  })

  it('requires the consent and a long enough password', () => {
    expect(failingFields({ ...valid, password: 'short', passwordConfirm: 'short', termsAccepted: false })).toEqual([
      'password',
      'termsAccepted',
    ])
  })

  it('requires the profile the admin decides on', () => {
    expect(failingFields({ ...valid, fullName: ' ', profession: 'student_teacher', organization: '' })).toEqual([
      'fullName',
      'organization',
      'profession',
    ])
  })

  it('never sends the confirmation to the backend', () => {
    const parsed = signUpSchema.parse(valid)
    expect(parsed).not.toHaveProperty('passwordConfirm')
  })
})

describe('avatarSchema', () => {
  it('accepts a preset or a photo, nothing else', () => {
    expect(avatarSchema.safeParse({ preset: 'dna' }).success).toBe(true)
    expect(avatarSchema.safeParse({ image: 'data:image/png;base64,AAAA' }).success).toBe(true)
    expect(avatarSchema.safeParse({ preset: '<script>' }).success).toBe(false)
    expect(avatarSchema.safeParse({ image: 'https://example.org/a.png' }).success).toBe(false)
  })
})

describe('profileUpdateSchema', () => {
  it('accepts and trims the expanded professional profile', () => {
    expect(profileUpdateSchema.parse({ fullName: ' Awa Diop ', profession: 'student' })).toEqual({
      fullName: 'Awa Diop',
      profession: 'student',
    })
  })

  it('requires a valid name and a known profession when one is given', () => {
    expect(profileUpdateSchema.safeParse({ fullName: ' ', profession: 'student' }).success).toBe(false)
    expect(profileUpdateSchema.safeParse({ fullName: 'Awa Diop', profession: 'astronaut' }).success).toBe(false)
  })

  it('leaves profession and institution out until the user fills them in', () => {
    expect(profileUpdateSchema.parse({ fullName: 'Awa Diop', organization: '  ' })).toEqual({ fullName: 'Awa Diop' })
    expect(profileUpdateSchema.parse({ fullName: 'Awa Diop', organization: ' CHU Fann ' })).toEqual({
      fullName: 'Awa Diop',
      organization: 'CHU Fann',
    })
  })
})

describe('resetPasswordFormSchema', () => {
  const token = 'x'.repeat(43)

  it('requires a token, a long enough password and the same confirmation', () => {
    const ok = { token, password: 'correct-horse-battery', passwordConfirm: 'correct-horse-battery' }
    expect(resetPasswordFormSchema.safeParse(ok).success).toBe(true)
    expect(resetPasswordFormSchema.safeParse({ ...ok, token: '' }).success).toBe(false)
    expect(resetPasswordFormSchema.safeParse({ ...ok, password: 'short', passwordConfirm: 'short' }).success).toBe(false)
    expect(resetPasswordFormSchema.safeParse({ ...ok, passwordConfirm: 'different-password' }).success).toBe(false)
  })
})
