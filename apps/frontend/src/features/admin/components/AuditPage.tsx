import { useState } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { ChevronLeft, ChevronRight, ScrollText } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import type { AdminJsonValue } from '@/shared/api/contracts'
import { AdminPageHeading, formatDateTime } from './AdminUi'
import { adminAuditQuery } from '../hooks'

const PAGE_SIZE = 50

export function AuditPage() {
  const { t, i18n } = useLingui()
  const [offset, setOffset] = useState(0)
  const { data } = useSuspenseQuery(adminAuditQuery(PAGE_SIZE, offset))

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeading
        title={<Trans>Journal d’activité administrative</Trans>}
        description={<Trans>Historique horodaté des décisions et des modifications effectuées par les administrateurs.</Trans>}
      />
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 text-sm">
          <span className="font-medium">{i18n.number(data.total)} <Trans>opérations enregistrées</Trans></span>
          <span className="text-muted-foreground"><Trans>Plus récentes en premier</Trans></span>
        </div>
        {data.items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-5 py-14 text-center text-muted-foreground">
            <ScrollText className="size-8 text-faint" aria-hidden="true" />
            <p className="font-medium"><Trans>Le journal est vide.</Trans></p>
            <p className="text-sm"><Trans>Les opérations administratives apparaîtront ici.</Trans></p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Date</Trans></th>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Administrateur</Trans></th>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Action</Trans></th>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Cible</Trans></th>
                  <th scope="col" className="px-5 py-3 font-medium"><Trans>Détails</Trans></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-5 py-3.5 text-muted-foreground">
                      <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, i18n.locale)}</time>
                    </td>
                    <td className="px-5 py-3.5">{entry.actorEmail ?? t`Administrateur supprimé`}</td>
                    <td className="px-5 py-3.5 font-medium"><AuditAction action={entry.action} /></td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {entry.targetType ?? '—'}{entry.targetId ? ` · ${entry.targetId}` : ''}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground"><AuditDetails details={entry.details} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <span className="text-xs text-muted-foreground">
            {data.total === 0 ? <Trans>Aucun résultat</Trans> : <Trans>{offset + 1}–{Math.min(offset + PAGE_SIZE, data.total)} sur {data.total}</Trans>}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={offset === 0} aria-label={t`Page précédente`} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
              <ChevronLeft aria-hidden="true" /><span className="hidden sm:inline"><Trans>Précédent</Trans></span>
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={offset + PAGE_SIZE >= data.total} aria-label={t`Page suivante`} onClick={() => setOffset(offset + PAGE_SIZE)}>
              <span className="hidden sm:inline"><Trans>Suivant</Trans></span><ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>
      <p className="text-xs leading-relaxed text-faint">
        <Trans>Le journal ne contient ni mots de passe ni contenu des conversations.</Trans>
      </p>
    </div>
  )
}

function AuditAction({ action }: { action: string }) {
  switch (action) {
    case 'user.approve':
      return <Trans>Approbation</Trans>
    case 'user.reject':
      return <Trans>Refus</Trans>
    case 'user.suspend':
      return <Trans>Suspension</Trans>
    case 'user.reactivate':
      return <Trans>Réactivation</Trans>
    case 'user.update':
      return <Trans>Modification de compte</Trans>
    case 'user.delete':
    case 'user.erase':
      return <Trans>Suppression de compte</Trans>
    case 'settings.update':
      return <Trans>Modification des paramètres</Trans>
    default:
      return action
  }
}

function AuditDetails({ details }: { details: Record<string, AdminJsonValue> }) {
  const fields = details.fields
  if (Array.isArray(fields) && fields.every((field) => typeof field === 'string')) {
    return <><Trans>Champs modifiés</Trans>: {fields.join(', ')}</>
  }
  if (details.withReason === true) return <Trans>Motif fourni</Trans>
  return <>—</>
}
