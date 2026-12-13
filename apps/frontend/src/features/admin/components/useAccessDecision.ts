import { useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import type { AccessRequest } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { useDecideAccessRequest } from '../hooks'

type DecisionOptions = {
  /** A quick approve button (dashboard) asks first; the review panel is already a deliberate step. */
  confirm?: boolean
  onDone?: () => void
}

/**
 * Approve or reject an access request with the same feedback everywhere (validation page, dashboard).
 * Approving sends the activation e-mail at once.
 */
export function useAccessDecision({ confirm = true, onDone }: DecisionOptions = {}) {
  const { t, i18n } = useLingui()
  const decide = useDecideAccessRequest()

  function submit(request: Pick<AccessRequest, 'id' | 'email' | 'fullName'>, decision: 'approve' | 'reject', reason?: string) {
    const name = request.fullName || request.email
    if (confirm && decision === 'approve' && !window.confirm(t`Valider le compte de ${name} ?`)) return
    decide.mutate(
      { id: request.id, decision, reason: decision === 'reject' ? reason : undefined },
      {
        onSuccess: (result) => {
          if (!result.ok) return toast.error(i18n._(errorMessage(new ApiError(result.code, 409))))
          toast.success(
            decision === 'approve'
              ? t`Compte de ${name} validé : l’e-mail d’activation est parti.`
              : t`Demande de ${name} refusée : le demandeur est prévenu par e-mail.`,
          )
          onDone?.()
        },
        onError: () => toast.error(i18n._(errorMessage(null))),
      },
    )
  }

  return { submit, isPending: decide.isPending }
}
