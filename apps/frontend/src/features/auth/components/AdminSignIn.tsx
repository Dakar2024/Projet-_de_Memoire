import { Trans, useLingui } from '@lingui/react/macro'
import { useNavigate, useParams, useHydrated } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Download, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Button } from '@/shared/components/ui/button'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { errorMessage, ApiError } from '@/shared/api/errors'
import type { AdminChallenge, AdminEnrolment, AdminSession, User } from '@/shared/api/contracts'
import { sessionQuery } from '../hooks'
import { adminSignInFn, adminTotpFn, adminTotpSetupFn, type AdminResult } from '../server'
import { adminSignInSchema } from '../schemas'
import { AuthHeading, Field, FormAlert, PasswordInput, inputClass } from './FormBits'

type Stage =
  | { kind: 'password' }
  | { kind: 'code'; challenge: AdminChallenge }
  | { kind: 'recovery-codes'; user: User; codes: string[] }

const submitClass = 'h-[54px] w-full rounded-xl text-base font-semibold'

/**
 * Admin entry point, separate from the user page: password, then a code from an authenticator app.
 * The first sign-in enrols the app and shows the recovery codes once (OWASP: MFA for privileged users).
 */
export function AdminSignIn() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { lang } = useParams({ from: '/$lang' })
  const [stage, setStage] = useState<Stage>({ kind: 'password' })

  function openSession(session: AdminSession) {
    if (session.recoveryCodes.length > 0) {
      setStage({ kind: 'recovery-codes', user: session.user, codes: session.recoveryCodes })
      return
    }
    enterAdmin(session.user)
  }

  function enterAdmin(user: User) {
    queryClient.setQueryData(sessionQuery.queryKey, user)
    navigate({ to: '/$lang/admin/dashboard', params: { lang } })
  }

  if (stage.kind === 'password') return <PasswordStep onChallenge={(challenge) => setStage({ kind: 'code', challenge })} />
  if (stage.kind === 'recovery-codes') {
    return <RecoveryCodes codes={stage.codes} onDone={() => enterAdmin(stage.user)} />
  }
  return (
    <CodeStep
      challenge={stage.challenge}
      onSession={openSession}
      onRestart={() => setStage({ kind: 'password' })}
    />
  )
}

function unwrap<T>(result: AdminResult<T>): T {
  if (!result.ok) throw new ApiError(result.code, 400)
  return result.value
}

function PasswordStep({ onChallenge }: { onChallenge: (challenge: AdminChallenge) => void }) {
  const hydrated = useHydrated()
  const { t, i18n } = useLingui()
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const start = useMutation({
    mutationFn: async (data: { email: string; password: string }) => unwrap(await adminSignInFn({ data })),
    onSuccess: onChallenge,
    onError: (error) => setFormError(i18n._(errorMessage(error))),
  })

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const form = new FormData(event.currentTarget)
    const parsed = adminSignInSchema.safeParse({
      email: String(form.get('email') ?? '').trim(),
      password: String(form.get('password') ?? ''),
    })
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((issue) => issue.path[0]))
      setFieldErrors({
        email: fields.has('email') ? t`Saisissez une adresse e-mail valide.` : undefined,
        password: fields.has('password') ? t`Saisissez votre mot de passe.` : undefined,
      })
      return
    }
    setFieldErrors({})
    start.mutate(parsed.data)
  }

  return (
    <div className="flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-1">
      <AdminBadge />
      <AuthHeading
        title={<Trans>Administration</Trans>}
        lead={<Trans>Accès réservé. Un code de votre application d'authentification vous sera demandé.</Trans>}
      />
      <form noValidate method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        {formError && <FormAlert>{formError}</FormAlert>}
        <Field label={<Trans>E-mail</Trans>} error={fieldErrors.email}>
          {(a11y) => <input {...a11y} name="email" type="email" autoComplete="username" className={inputClass} />}
        </Field>
        <Field label={<Trans>Mot de passe</Trans>} error={fieldErrors.password}>
          {(a11y) => <PasswordInput {...a11y} name="password" autoComplete="current-password" />}
        </Field>
        <Button type="submit" size="lg" className={submitClass} disabled={!hydrated || start.isPending}>
          {start.isPending ? <Trans>Vérification…</Trans> : <Trans>Continuer</Trans>}
        </Button>
      </form>
      <LocalizedLink
        to="/sign-in"
        className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        <Trans>Vous êtes utilisateur ? Connexion utilisateur</Trans>
      </LocalizedLink>
    </div>
  )
}

function CodeStep({
  challenge,
  onSession,
  onRestart,
}: {
  challenge: AdminChallenge
  onSession: (session: AdminSession) => void
  onRestart: () => void
}) {
  const hydrated = useHydrated()
  const { t, i18n } = useLingui()
  const enrolling = challenge.step === 'enroll'
  const [useRecovery, setUseRecovery] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  // Bumped after a refused code so the field comes back empty and focused for the next one.
  const [attempt, setAttempt] = useState(0)

  const setup = useMutation({
    mutationFn: async () => unwrap(await adminTotpSetupFn({ data: { challenge: challenge.challenge } })),
    onError: (error) => setFormError(i18n._(errorMessage(error))),
  })
  const { mutate: startSetup } = setup
  useEffect(() => {
    if (enrolling) startSetup()
  }, [enrolling, startSetup])

  const submit = useMutation({
    mutationFn: async (input: { code: string } | { recoveryCode: string }) =>
      unwrap(
        await adminTotpFn({
          data: { challenge: challenge.challenge, mode: enrolling ? 'enable' : 'verify', ...input },
        }),
      ),
    onSuccess: onSession,
    onError: (error) => {
      setFormError(i18n._(errorMessage(error)))
      setAttempt((value) => value + 1)
    },
  })

  // An expired challenge (5 min) or a password changed meanwhile: back to the first step.
  const expired = submit.error instanceof ApiError && ['unauthorized', 'invalid_credentials'].includes(submit.error.code)

  // Six digits typed or pasted is a complete code: submit without a click, as authenticator prompts usually do.
  function onCodeInput(event: ChangeEvent<HTMLInputElement>) {
    if (useRecovery || submit.isPending || (enrolling && !setup.data)) return
    if (/^\d{6}$/.test(event.currentTarget.value.replace(/\s/g, ''))) event.currentTarget.form?.requestSubmit()
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const value = String(new FormData(event.currentTarget).get('code') ?? '').replace(/\s/g, '')
    if (useRecovery) {
      if (value.length < 10) return setFormError(t`Saisissez un code de secours complet (XXXXX-XXXXX).`)
      return submit.mutate({ recoveryCode: value })
    }
    if (!/^\d{6}$/.test(value)) return setFormError(t`Saisissez les 6 chiffres affichés par l'application.`)
    submit.mutate({ code: value })
  }

  return (
    <div className="flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-1">
      <AdminBadge />
      <AuthHeading
        title={enrolling ? <Trans>Activer la double authentification</Trans> : <Trans>Code de vérification</Trans>}
        lead={
          enrolling ? (
            <Trans>
              Première connexion : scannez le QR code, puis saisissez le code affiché par l'application. La connexion
              se fait dès le 6e chiffre.
            </Trans>
          ) : useRecovery ? (
            <Trans>Saisissez l'un de vos codes de secours. Chaque code ne sert qu'une fois.</Trans>
          ) : (
            <Trans>Saisissez le code à 6 chiffres affiché par votre application d'authentification.</Trans>
          )
        }
      />
      {enrolling && <EnrolmentCard enrolment={setup.data} pending={setup.isPending} />}
      <form noValidate method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        {formError && <FormAlert>{formError}</FormAlert>}
        <Field label={useRecovery ? <Trans>Code de secours</Trans> : <Trans>Code à 6 chiffres</Trans>}>
          {(a11y) => (
            <input
              {...a11y}
              key={`${useRecovery ? 'recovery' : 'totp'}-${attempt}`}
              name="code"
              autoFocus
              autoComplete="one-time-code"
              onChange={onCodeInput}
              inputMode={useRecovery ? 'text' : 'numeric'}
              maxLength={useRecovery ? 20 : 7}
              placeholder={useRecovery ? 'XXXXX-XXXXX' : t`Veuillez saisir le code généré par Google`}
              // The sentence placeholder keeps the normal font; the typed code stays spaced out for reading.
              className={`${inputClass} font-mono tracking-[0.2em] placeholder:font-sans placeholder:tracking-normal`}
            />
          )}
        </Field>
        <Button
          type="submit"
          size="lg"
          className={submitClass}
          disabled={!hydrated || submit.isPending || (enrolling && !setup.data)}
        >
          {submit.isPending ? <Trans>Vérification…</Trans> : enrolling ? <Trans>Activer et se connecter</Trans> : <Trans>Se connecter</Trans>}
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {!enrolling && (
          <button
            type="button"
            onClick={() => {
              setUseRecovery((value) => !value)
              setFormError(null)
            }}
            className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4 hover:text-primary"
          >
            {useRecovery ? <Trans>Utiliser l'application</Trans> : <Trans>Utiliser un code de secours</Trans>}
          </button>
        )}
        {(expired || enrolling) && (
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex min-h-11 items-center font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            <Trans>Recommencer</Trans>
          </button>
        )}
      </div>
    </div>
  )
}

function EnrolmentCard({ enrolment, pending }: { enrolment: AdminEnrolment | undefined; pending: boolean }) {
  const { t } = useLingui()
  if (pending || !enrolment) {
    return (
      <div role="status" className="h-[244px] animate-pulse rounded-2xl border border-border bg-muted/50">
        <span className="sr-only">
          <Trans>Préparation du QR code…</Trans>
        </span>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
      <p>
        <Trans>Ouvrez Google Authenticator (ou une autre application d'authentification) et scannez ce code.</Trans>
      </p>
      <img
        src={enrolment.qrCode}
        alt={t`QR code à scanner avec l'application d'authentification`}
        className="mx-auto size-44 rounded-lg bg-white p-2"
      />
    </div>
  )
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false)
  const { t } = useLingui()
  const text = codes.join('\n')

  function download() {
    const url = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'genomica-codes-de-secours.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-1">
      <AdminBadge />
      <AuthHeading
        title={<Trans>Vos codes de secours</Trans>}
        lead={
          <Trans>
            Ils remplacent l'application si vous perdez votre téléphone. Chaque code sert une fois. Ils ne seront plus
            jamais affichés : rangez-les hors de cet ordinateur.
          </Trans>
        }
      />
      <ul className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-card p-5 font-mono text-[15px] tracking-wider">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton value={text} label={t`Copier les codes`} />
        <Button type="button" variant="outline" onClick={download}>
          <Download aria-hidden className="size-4" />
          <Trans>Télécharger (.txt)</Trans>
        </Button>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
          className="size-5 accent-primary"
        />
        <Trans>J'ai enregistré mes codes de secours en lieu sûr.</Trans>
      </label>
      <Button type="button" size="lg" className={submitClass} disabled={!saved} onClick={onDone}>
        <Trans>Accéder à l'administration</Trans>
      </Button>
    </div>
  )
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
      }}
    >
      {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
      {copied ? <Trans>Copié</Trans> : label}
    </Button>
  )
}

function AdminBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
      <ShieldCheck aria-hidden className="size-3.5" />
      <Trans>Espace administrateur</Trans>
    </span>
  )
}
