// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SignUpForm } from './SignUpForm'

const mutate = vi.fn()

vi.mock('@tanstack/react-router', () => ({ useHydrated: () => true }))
vi.mock('@/shared/components/LocalizedLink', () => ({
  LocalizedLink: ({ children }: { children: React.ReactNode }) => <a href="#link">{children}</a>,
}))
vi.mock('./FormBits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./FormBits')>()),
  AuthTabs: () => null,
}))
vi.mock('./SsoBlock', () => ({ SsoBlock: () => null }))
vi.mock('../hooks', () => ({ useSignUp: () => ({ mutate, isPending: false }) }))

i18n.load('fr', {})
i18n.activate('fr')

const PASSWORD = 'Abcdefghijk1!'

function renderForm() {
  render(
    <I18nProvider i18n={i18n}>
      <SignUpForm />
    </I18nProvider>,
  )
}

function type(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function fillStepOne() {
  type(/^Nom complet/, 'Awa Diop')
  type(/^Fonction/, 'student')
  type(/^Établissement/, 'UCAD')
  fireEvent.click(screen.getByRole('button', { name: /Continuer/ }))
}

beforeEach(() => mutate.mockReset())
afterEach(cleanup)

describe('SignUpForm', () => {
  it('keeps step 1 until the profile is complete, without checking the account fields', () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: /Continuer/ }))
    expect(screen.getByText('Indiquez votre nom complet.')).toBeTruthy()
    expect(screen.getByText('Choisissez votre fonction.')).toBeTruthy()
    expect(screen.queryByText('Saisissez une adresse e-mail valide.')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Qui êtes-vous ?' })).toBeTruthy()
  })

  it('recaps the profile on step 2 and can go back with the values kept', () => {
    renderForm()
    fillStepOne()
    expect(screen.getByRole('heading', { name: 'Votre compte' })).toBeTruthy()
    expect(screen.getByText('Awa Diop')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect((screen.getByLabelText(/^Nom complet/) as HTMLInputElement).value).toBe('Awa Diop')
  })

  it('sends the whole request once, then shows the confirmation', () => {
    mutate.mockImplementation((_request: unknown, options?: { onSuccess: (result: { ok: true }) => void }) =>
      options?.onSuccess({ ok: true }),
    )
    renderForm()
    fillStepOne()
    type(/^Adresse e-mail/, 'awa@ucad.sn')
    type(/^Mot de passe/, PASSWORD)
    type(/^Confirmer le mot de passe/, PASSWORD)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }))

    expect(mutate).toHaveBeenCalledTimes(1)
    expect(mutate.mock.calls[0][0]).toEqual({
      fullName: 'Awa Diop',
      profession: 'student',
      organization: 'UCAD',
      email: 'awa@ucad.sn',
      password: PASSWORD,
      termsAccepted: true,
      noPatientDataPledge: true,
    })
    expect(screen.getByText('Votre demande de création de compte a bien été reçue')).toBeTruthy()
  })
})
