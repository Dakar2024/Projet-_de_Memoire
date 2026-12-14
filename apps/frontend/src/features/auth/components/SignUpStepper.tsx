import { Trans } from '@lingui/react/macro'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const STOPS: ReactNode[] = [<Trans key="you">Vous</Trans>, <Trans key="account">Votre compte</Trans>, <Trans key="sent">Envoyé</Trans>]
const LAST = STOPS.length - 1

/**
 * Progress of the sign-up: a ring slides from stop to stop and the line fills behind it.
 * Decorative: each step announces itself through its own heading, so this stays hidden from screen readers.
 */
export function SignUpStepper({ at }: { at: number }) {
  const offset = `${(at / LAST) * 100}%`
  const move = 'transition-[left,width] duration-500 ease-in-out motion-reduce:transition-none'

  return (
    <div aria-hidden="true" className="flex flex-col gap-2.5 px-[22px]">
      <div className="relative h-11">
        <span className="absolute inset-x-0 top-5 h-1 rounded-full bg-border" />
        <span className={cn('absolute left-0 top-5 h-1 rounded-full bg-primary', move)} style={{ width: offset }} />
        {STOPS.map((_, i) => (
          <span
            key={i}
            className={cn(
              'absolute top-2 flex size-7 -translate-x-1/2 items-center justify-center rounded-full text-xs font-bold',
              i < at ? 'bg-primary text-primary-foreground' : 'border-2 border-border bg-background text-muted-foreground',
            )}
            style={{ left: `${(i / LAST) * 100}%` }}
          >
            {i < at ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
          </span>
        ))}
        <span
          className={cn(
            'absolute top-0 flex size-11 -translate-x-1/2 items-center justify-center rounded-full border-[3px] border-primary bg-background shadow-[0_0_0_6px_color-mix(in_oklab,var(--primary)_12%,transparent)]',
            move,
          )}
          style={{ left: offset }}
        >
          <span className="size-3 rounded-full bg-primary" />
        </span>
      </div>
      <div className="relative h-[18px] text-[12.5px] font-semibold">
        {STOPS.map((label, i) => (
          <span
            key={i}
            className={cn(
              'absolute top-0 whitespace-nowrap',
              i === 0 ? '-translate-x-[22px]' : i === LAST ? '-translate-x-[calc(100%-22px)]' : '-translate-x-1/2',
              i <= at ? 'text-foreground' : 'text-muted-foreground',
            )}
            style={{ left: `${(i / LAST) * 100}%` }}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}
