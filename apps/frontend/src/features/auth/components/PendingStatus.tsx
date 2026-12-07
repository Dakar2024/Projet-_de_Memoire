import { Trans } from '@lingui/react/macro'
import { Check, MailCheck, Send } from 'lucide-react'
import type { ReactNode } from 'react'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { buttonVariants } from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'
import { ResendVerification } from './ResendVerification'

type StepState = 'done' | 'current' | 'todo'

/**
 * Waiting screen after a sign-up, or after signing in to an account that is not active yet.
 * The steps mirror the account state machine: admin review, then the activation link of the approval e-mail.
 */
export function PendingStatus({ reason }: { reason: 'pending_review' | 'pending_activation' }) {
  const approved = reason === 'pending_activation'

  return (
    <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-bottom-1">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-success/14 text-success">
        {approved ? <MailCheck className="size-7" aria-hidden="true" /> : <Send className="size-7" aria-hidden="true" />}
      </span>
      <div className="flex flex-col gap-2" role="status">
        <h1 className="text-[30px] font-semibold tracking-[-0.03em]">
          {approved ? <Trans>Votre compte est validé</Trans> : <Trans>Votre demande a bien été envoyée</Trans>}
        </h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          {approved ? (
            <Trans>
              Ouvrez l’e-mail « Compte validé » et cliquez sur « Activer mon compte » : vous pourrez ensuite vous
              connecter.
            </Trans>
          ) : (
            <Trans>
              Votre demande de création de compte a été transmise à un administrateur. Veuillez patienter : vous recevrez
              un e-mail dès que votre compte sera validé.
            </Trans>
          )}
        </p>
      </div>
      <ol className="flex flex-col gap-[18px] rounded-2xl border border-border bg-card p-5">
        <Step n={1} state="done" title={<Trans>Demande envoyée</Trans>} />
        <Step
          n={2}
          state={approved ? 'done' : 'current'}
          title={<Trans>Validation par un administrateur</Trans>}
          detail={approved ? <Trans>Compte validé</Trans> : <Trans>Vous recevrez un e-mail</Trans>}
        />
        <Step
          n={3}
          state={approved ? 'current' : 'todo'}
          title={<Trans>Activation du compte</Trans>}
          detail={<Trans>Un clic sur le lien de l’e-mail de validation</Trans>}
        />
      </ol>
      {approved && <ResendVerification />}
      <div className="flex flex-wrap gap-2.5">
        <LocalizedLink to="/" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-[46px] flex-1')}>
          <Trans>Retour à l'accueil</Trans>
        </LocalizedLink>
      </div>
    </div>
  )
}

function Step({ n, state, title, detail }: { n: number; state: StepState; title: ReactNode; detail?: ReactNode }) {
  return (
    <li className="flex items-start gap-3.5" aria-current={state === 'current' ? 'step' : undefined}>
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold',
          state === 'done' && 'bg-success text-white',
          state === 'current' && 'border-2 border-primary text-primary',
          state === 'todo' && 'border-2 border-border text-faint',
        )}
        aria-hidden="true"
      >
        {state === 'done' ? <Check className="size-3.5" strokeWidth={3} /> : n}
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        {detail && <span className="text-[13px] text-muted-foreground">{detail}</span>}
      </div>
    </li>
  )
}
