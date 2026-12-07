import { useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import type { AccessRequest } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { useDecideAccessRequest } from '../hooks'

/**
 * Approve or reject an access request with the same confirmation and feedback everywhere
 * (validation page, dashboard). Approving asks for confirmation: it grants access at once.
 */
export function useAccessDecision() {
  const { t, i18n } = useLingui()
  const decide = useDecideAccessRequest()

  function submit(request: Pick<AccessRequest, 'id' | 'email' | 'fullName'>, decision: 'approve' | 'reject', reason?: string) {
    const name = request.fullName || request.email
    if (decision === 'approve' && !window.confirm(t`Accorder l’accès à ${name} ?`)) return
    decide.mutate(
      { id: request.id, decision, reason: decision === 'reject' ? reason : undefined },
      {
        onSuccess: (result) => {
          if (!result.ok) return toast.error(i18n._(errorMessage(new ApiError(result.code, 409))))
          toast.success(decision === 'approve' ? t`Accès accordé à ${name}.` : t`Demande de ${name} refusée.`)
        },
        onError: () => toast.error(i18n._(errorMessage(null))),
      },
    )
  }

  return { submit, isPending: decide.isPending }
}
