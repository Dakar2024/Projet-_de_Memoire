import { Trans, useLingui } from '@lingui/react/macro'
import { useHydrated } from '@tanstack/react-router'
import { Logo } from '@/shared/components/brand/Logo'
import { greetingPeriod } from '../greeting'

/** Opening screen of a new conversation: a greeting, then the composer below takes the question. */
export function EmptyState({ name }: { name: string }) {
  const { t } = useLingui()
  // The server does not know the user's clock: the greeting waits for the browser's local hour.
  const hydrated = useHydrated()
  const greeting = greetingPeriod(new Date().getHours()) === 'evening' ? t`Bonsoir ${name}` : t`Bonjour ${name}`

  return (
    <div className="flex flex-col items-center gap-7 text-center">
      <div className="logo-glow">
        <Logo size={52} />
      </div>
      <div className="flex flex-col gap-2">
        {name && (
          // Same line height before hydration, so the title does not jump when the greeting appears.
          <p className="min-h-6 text-muted-foreground">{hydrated ? greeting : null}</p>
        )}
        <h1 className="text-[clamp(28px,4vw,40px)] font-semibold leading-tight tracking-[-0.025em]">
          <Trans>Quel variant examinons-nous aujourd'hui ?</Trans>
        </h1>
      </div>
    </div>
  )
}
