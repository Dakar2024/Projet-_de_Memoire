import { useEffect, useRef } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import type { DomainAccounts } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { Button } from '@/shared/components/ui/button'
import { useSuspendDomain } from '../hooks'

/**
 * Shown after a personal domain is removed from the allowed list. Existing accounts are kept by default:
 * closing a domain only stops new requests; suspending them is a separate, explicit choice.
 */
export function DomainClosingDialog({ domains, onClose }: { domains: DomainAccounts[]; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const suspend = useSuspendDomain()
  const total = domains.reduce((sum, item) => sum + item.active, 0)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  async function suspendAll() {
    let suspended = 0
    for (const { domain } of domains) {
      const result = await suspend.mutateAsync(domain).catch(() => null)
      if (!result) return toast.error(i18n._(errorMessage(null)))
      if (!result.ok) return toast.error(i18n._(errorMessage(new ApiError(result.code, 409))))
      suspended += result.value
    }
    toast.success(t`${suspended} compte(s) suspendu(s). Ils restent réactivables un par un depuis leur fiche.`)
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="domain-closing-title"
      className="fixed inset-0 m-auto w-[min(94vw,520px)] rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-2">
          <h2 id="domain-closing-title" className="text-lg font-semibold">
            <Trans>Domaine retiré : que faire des comptes existants ?</Trans>
          </h2>
          <p className="text-sm text-muted-foreground">
            <Trans>
              Les nouvelles inscriptions avec ce domaine sont désormais refusées. Les comptes déjà validés continuent de
              fonctionner, sauf si vous décidez de les suspendre.
            </Trans>
          </p>
        </div>
        <ul className="divide-y divide-border rounded-xl border border-border text-sm">
          {domains.map((item) => (
            <li key={item.domain} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span className="font-medium">@{item.domain}</span>
              <span className="text-muted-foreground">
                <Trans>{item.active} compte(s) actif(s)</Trans>
                {item.pending > 0 && <> · <Trans>{item.pending} demande(s) en attente, toujours à examiner</Trans></>}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="destructive" disabled={suspend.isPending} onClick={suspendAll}>
            <Trans>Suspendre {total} compte(s)</Trans>
          </Button>
          {/* Focused first: keeping the accounts is the default, the least surprising outcome. */}
          <Button type="button" autoFocus disabled={suspend.isPending} onClick={() => dialogRef.current?.close()}>
            <Trans>Garder ces comptes</Trans>
          </Button>
        </div>
      </div>
    </dialog>
  )
}
