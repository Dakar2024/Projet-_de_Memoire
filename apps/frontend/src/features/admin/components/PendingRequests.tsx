import { Trans, useLingui } from '@lingui/react/macro'
import { useSuspenseQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowRight, Check, Inbox } from 'lucide-react'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { Button } from '@/shared/components/ui/button'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { cn } from '@/lib/utils'
import { accessRequestsQuery } from '../hooks'
import { LONG_WAIT_DAYS, oldestRequests, waitingDays } from '../pending'
import { useAccessDecision } from './useAccessDecision'

/**
 * The oldest access requests, approvable in place. Rejecting goes through the validation page,
 * the only place with the optional reason e-mailed to the requester.
 */
export function PendingRequests() {
  const { t, i18n } = useLingui()
  const { data: requests } = useSuspenseQuery(accessRequestsQuery)
  const decision = useAccessDecision()
  const shown = oldestRequests(requests)
  const now = Date.now()
  const relative = new Intl.RelativeTimeFormat(i18n.locale, { numeric: 'auto' })

  return (
    <section
      aria-labelledby="pending-requests-title"
      className="flex min-w-0 flex-col gap-4 rounded-[22px] border border-border/80 bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pending-requests-title" className="text-[15px] font-semibold tracking-tight">
          <Trans>Demandes à traiter</Trans>
        </h2>
        {requests.length > 0 && (
          <span className="text-xs text-muted-foreground">
            <Trans>{i18n.number(requests.length)} en attente</Trans>
          </span>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center text-sm text-muted-foreground">
          <Inbox className="size-6 text-faint" aria-hidden="true" />
          <Trans>Aucune demande en attente.</Trans>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {shown.map((request) => {
            const days = waitingDays(request.createdAt, now)
            const late = days >= LONG_WAIT_DAYS
            const name = request.fullName || request.email
            return (
              <li key={request.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[request.profession ? i18n._(PROFESSION_LABELS[request.profession]) : null, request.organization]
                      .filter(Boolean)
                      .join(' · ') || request.email}
                  </p>
                </div>
                <span className={cn('inline-flex items-center gap-1 text-xs tabular-nums', late ? 'font-medium text-warning' : 'text-faint')}>
                  {late && <AlertTriangle className="size-3.5" aria-hidden="true" />}
                  <time dateTime={request.createdAt}>{relative.format(-days, 'day')}</time>
                </span>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    disabled={decision.isPending}
                    onClick={() => decision.submit(request, 'approve')}
                    aria-label={t`Approuver la demande de ${name}`}
                  >
                    <Check aria-hidden="true" />
                    <Trans>Approuver</Trans>
                  </Button>
                  <LocalizedLink
                    to="/admin/requests"
                    className="inline-flex h-8 items-center rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={t`Refuser la demande de ${name} (page des validations)`}
                  >
                    <Trans>Refuser…</Trans>
                  </LocalizedLink>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {requests.length > shown.length && (
        <LocalizedLink to="/admin/requests" className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
          <Trans>Voir les {i18n.number(requests.length)} demandes</Trans>
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </LocalizedLink>
      )}
    </section>
  )
}
