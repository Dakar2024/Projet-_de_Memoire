import { Trans, useLingui } from '@lingui/react/macro'
import { useHydrated } from '@tanstack/react-router'
import { ArrowRight, Send } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button, buttonVariants } from '@/shared/components/ui/button'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { PROFESSIONS, type Profession } from '@/shared/api/contracts'
import { cn } from '@/lib/utils'
import { useSignUp } from '../hooks'
import { PROFESSION_LABELS } from '../professions'
import { PASSWORD_MIN_LENGTH, signUpFormSchema } from '../schemas'
import { AuthHeading, AuthTabs, Field, FormAlert, PasswordInput, PasswordStrength, inputClass } from './FormBits'
import { SignUpStepper } from './SignUpStepper'
import { SsoBlock } from './SsoBlock'

type Values = {
  fullName: string
  profession: Profession | ''
  organization: string
  email: string
  password: string
  passwordConfirm: string
  consent: boolean
}
type FieldName = 'fullName' | 'profession' | 'organization' | 'email' | 'password' | 'passwordConfirm' | 'consent'
type Step = 1 | 2

const EMPTY: Values = {
  fullName: '',
  profession: '',
  organization: '',
  email: '',
  password: '',
  passwordConfirm: '',
  consent: false,
}
// Each step only reports its own fields: the next step's empty fields must not block "Continuer".
const STEP_FIELDS: Record<Step, FieldName[]> = {
  1: ['fullName', 'profession', 'organization'],
  2: ['email', 'password', 'passwordConfirm', 'consent'],
}
// Fixed height: in the column of step 1 a flex-1 would cancel it and flatten the button.
const PRIMARY = 'h-[54px] w-full rounded-xl text-base font-semibold'
const SECONDARY = 'h-[54px] rounded-xl px-[18px] text-[15px]'
const STEP_IN = 'flex flex-col gap-5 animate-in fade-in slide-in-from-right-6 duration-300 motion-reduce:animate-none'

/**
 * Access request in two short steps (who you are, then the account), then a confirmation in place.
 * The profile is what the admin reads in the notification e-mail; nothing is sent before the last step.
 */
export function SignUpForm() {
  // Before hydration a click would submit the native form and reload the page with the fields emptied.
  const hydrated = useHydrated()
  const { t, i18n } = useLingui()
  const signUp = useSignUp()
  const [values, setValues] = useState<Values>(EMPTY)
  const [step, setStep] = useState<Step>(1)
  const [sent, setSent] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)

  // Moves focus to the new step's heading so a screen reader announces it; not on the first paint.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    headingRef.current?.focus()
  }, [step, sent])

  const messages: Record<FieldName, string> = {
    fullName: t`Indiquez votre nom complet.`,
    profession: t`Choisissez votre fonction.`,
    organization: t`Indiquez votre établissement.`,
    email: t`Saisissez une adresse e-mail valide.`,
    password: t`${PASSWORD_MIN_LENGTH} caractères minimum.`,
    passwordConfirm: t`Les mots de passe ne correspondent pas.`,
    consent: t`Vous devez accepter ces conditions pour continuer.`,
  }

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors(({ [key]: _cleared, ...rest }) => rest)
  }

  function parse() {
    return signUpFormSchema.safeParse({
      fullName: values.fullName,
      profession: values.profession,
      organization: values.organization,
      email: values.email.trim(),
      password: values.password,
      passwordConfirm: values.passwordConfirm,
      termsAccepted: values.consent,
      noPatientDataPledge: values.consent,
    })
  }

  function errorsOf(current: Step): Partial<Record<FieldName, string>> {
    const parsed = parse()
    const found: Partial<Record<FieldName, string>> = {}
    for (const issue of parsed.error?.issues ?? []) {
      const path = String(issue.path[0])
      const name: FieldName = path === 'termsAccepted' || path === 'noPatientDataPledge' ? 'consent' : (path as FieldName)
      if (STEP_FIELDS[current].includes(name)) found[name] = messages[name]
    }
    return found
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const found = errorsOf(step)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    if (step === 1) return setStep(2)

    const parsed = parse()
    if (!parsed.success) return
    const { passwordConfirm: _confirm, ...request } = parsed.data
    signUp.mutate(request, {
      onSuccess: (result) => {
        if (result.ok) return setSent(true)
        setFormError(i18n._(errorMessage(new ApiError(result.code, 400))))
      },
      onError: () => setFormError(i18n._(errorMessage(null))),
    })
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-8">
        <SignUpStepper at={2} />
        <div className={STEP_IN} role="status">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-success/14 text-success">
            <Send className="size-7" aria-hidden="true" />
          </span>
          <h1 ref={headingRef} tabIndex={-1} className="text-[30px] font-semibold tracking-[-0.03em] outline-none">
            <Trans>Votre demande de création de compte a bien été reçue</Trans>
          </h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            <Trans>
              Veuillez patienter : un administrateur doit valider votre compte. Vous recevrez un e-mail à{' '}
              <strong className="text-foreground">{values.email}</strong> dès sa décision.
            </Trans>
          </p>
          <LocalizedLink to="/" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-[46px] self-start')}>
            <Trans>Retour à l'accueil</Trans>
          </LocalizedLink>
        </div>
      </div>
    )
  }

  const busy = !hydrated || signUp.isPending

  return (
    <div className="flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-1">
      <AuthHeading
        title={<Trans>Demander un accès</Trans>}
        lead={<Trans>Deux étapes courtes. Un administrateur examine chaque demande avant d'ouvrir l'accès.</Trans>}
      />
      <AuthTabs current="sign-up" />
      <SignUpStepper at={step - 1} />
      <form noValidate method="post" onSubmit={onSubmit} aria-labelledby="sign-up-step" className="flex flex-col gap-5">
        {step === 1 && <SsoBlock />}
        {formError && <FormAlert>{formError}</FormAlert>}
        <div key={step} className={STEP_IN}>
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-xs uppercase tracking-[0.06em] text-primary">
              <Trans>Étape {step} sur 2</Trans>
            </span>
            <h2 id="sign-up-step" ref={headingRef} tabIndex={-1} className="text-[22px] font-semibold outline-none">
              {step === 1 ? <Trans>Qui êtes-vous ?</Trans> : <Trans>Votre compte</Trans>}
            </h2>
            <p className="text-sm leading-normal text-muted-foreground">
              {step === 1 ? (
                <Trans>L'administrateur s'appuie sur ces informations pour valider votre accès.</Trans>
              ) : (
                <Trans>Dernière étape : l'adresse où vous recevrez la réponse, et votre mot de passe.</Trans>
              )}
            </p>
          </div>
          {step === 1 ? (
            <>
              <Field label={<Trans>Nom complet</Trans>} error={errors.fullName}>
                {(a11y) => (
                  <input
                    {...a11y}
                    name="fullName"
                    autoComplete="name"
                    placeholder={t`Prénom Nom`}
                    value={values.fullName}
                    onChange={(e) => set('fullName', e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Field label={<Trans>Fonction</Trans>} error={errors.profession}>
                {(a11y) => (
                  <select
                    {...a11y}
                    name="profession"
                    value={values.profession}
                    onChange={(e) => set('profession', e.target.value as Profession | '')}
                    className={inputClass}
                  >
                    <option value="">{t`Choisissez votre fonction`}</option>
                    {PROFESSIONS.map((profession) => (
                      <option key={profession} value={profession}>
                        {i18n._(PROFESSION_LABELS[profession])}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field
                label={<Trans>Établissement</Trans>}
                error={errors.organization}
                hint={<Trans>Hôpital, laboratoire ou université où vous exercez.</Trans>}
              >
                {(a11y) => (
                  <input
                    {...a11y}
                    name="organization"
                    autoComplete="organization"
                    placeholder={t`CHU, laboratoire, université…`}
                    value={values.organization}
                    onChange={(e) => set('organization', e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Button type="submit" size="lg" className={PRIMARY} disabled={busy}>
                <Trans>Continuer</Trans>
                <ArrowRight className="size-[18px]" aria-hidden="true" />
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-3">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <strong className="text-sm">{values.fullName}</strong>
                  <span className="text-[12.5px] text-muted-foreground">
                    {values.profession && i18n._(PROFESSION_LABELS[values.profession])} · {values.organization}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="shrink-0 p-1 text-[13px] font-semibold text-primary underline underline-offset-[3px]"
                >
                  <Trans>Modifier</Trans>
                </button>
              </div>
              <Field
                label={<Trans>Adresse e-mail</Trans>}
                error={errors.email}
                hint={<Trans>Toute adresse est acceptée. La réponse de l'administrateur y sera envoyée.</Trans>}
              >
                {(a11y) => (
                  <input
                    {...a11y}
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="prenom.nom@exemple.org"
                    value={values.email}
                    onChange={(e) => set('email', e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Field label={<Trans>Mot de passe</Trans>} error={errors.password}>
                {(a11y) => (
                  <div className="flex flex-col gap-2.5">
                    <PasswordInput
                      {...a11y}
                      name="password"
                      autoComplete="new-password"
                      placeholder={t`${PASSWORD_MIN_LENGTH} caractères minimum`}
                      value={values.password}
                      onChange={(e) => set('password', e.target.value)}
                    />
                    <PasswordStrength password={values.password} />
                  </div>
                )}
              </Field>
              <Field label={<Trans>Confirmer le mot de passe</Trans>} error={errors.passwordConfirm}>
                {(a11y) => (
                  <PasswordInput
                    {...a11y}
                    name="passwordConfirm"
                    autoComplete="new-password"
                    value={values.passwordConfirm}
                    onChange={(e) => set('passwordConfirm', e.target.value)}
                  />
                )}
              </Field>
              <div className="flex flex-col gap-1">
                <label className="flex items-start gap-3 text-sm leading-normal text-muted-foreground">
                  <input
                    type="checkbox"
                    name="consent"
                    checked={values.consent}
                    onChange={(e) => set('consent', e.target.checked)}
                    aria-invalid={Boolean(errors.consent)}
                    className="mt-0.5 size-[18px] shrink-0 accent-primary"
                  />
                  <span>
                    <Trans>
                      J'accepte les{' '}
                      <LocalizedLink to="/terms" target="_blank" className="text-foreground underline underline-offset-4">
                        conditions d'utilisation
                      </LocalizedLink>{' '}
                      et la{' '}
                      <LocalizedLink to="/privacy" target="_blank" className="text-foreground underline underline-offset-4">
                        politique de confidentialité
                      </LocalizedLink>
                      , et je m'engage à ne saisir aucune donnée permettant d'identifier un patient.
                    </Trans>
                  </span>
                </label>
                {errors.consent && (
                  <span role="alert" className="pl-[30px] text-xs text-destructive">
                    {errors.consent}
                  </span>
                )}
              </div>
              <div className="flex gap-2.5">
                <Button type="button" variant="outline" size="lg" className={SECONDARY} onClick={() => setStep(1)}>
                  <Trans>Retour</Trans>
                </Button>
                <Button type="submit" size="lg" className={cn(PRIMARY, 'w-auto flex-1')} disabled={busy}>
                  {signUp.isPending ? <Trans>Envoi…</Trans> : <Trans>Envoyer ma demande</Trans>}
                </Button>
              </div>
            </>
          )}
        </div>
      </form>
    </div>
  )
}
