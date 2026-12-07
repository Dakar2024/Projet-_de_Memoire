import { Trans, useLingui } from '@lingui/react/macro'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Check, Clock3, Inbox, X, History } from 'lucide-react'
import { useState } from 'react'
import type { AccessRequest, AdminUser } from '@/shared/api/contracts'
import { Button } from '@/shared/components/ui/button'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { inputClass } from '@/features/auth/components/FormBits'
import { cn } from '@/lib/utils'
import { Link, useParams } from '@tanstack/react-router'
import { accessRequestsQuery, adminAuditQuery, adminUserQuery, pendingAccountsQuery } from '../hooks'
import { useAccessDecision } from './useAccessDecision'
import { AdminPageHeading, AdminStatusBadge, MetricCard, formatDateTime } from './AdminUi'

/** Completed profiles waiting for a decision, oldest first. Each decision is e-mailed and audited. */
export function AccessRequests() {
  const { data: requests } = useSuspenseQuery(accessRequestsQuery)
  const { data: audit } = useSuspenseQuery(adminAuditQuery(100, 0))
  const { data: waiting } = useSuspenseQuery(pendingAccountsQuery)
  // The user must confirm the address first: shown read-only, nothing to decide yet.
  const inProgress = waiting.items.filter((user) => user.accountStatus !== 'pending_review')
  const { i18n } = useLingui()
  const [view, setView] = useState<'pending' | 'in_progress' | 'processed'>('pending')
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const selectedUser = useQuery({ ...adminUserQuery(selectedUserId ?? ''), enabled: selectedUserId !== null, retry: false })
  const decisions = audit.items.filter((entry) => entry.action === 'user.approve' || entry.action === 'user.reject')
  const approvedCount = decisions.filter((entry) => entry.action === 'user.approve').length
  const rejectedCount = decisions.filter((entry) => entry.action === 'user.reject').length

  return (
    <section className="flex flex-col gap-7">
      <AdminPageHeading
        title={<Trans>Demandes d’accès</Trans>}
        description={<Trans>Profils complétés, en attente de votre décision. Le demandeur est prévenu par e-mail.</Trans>}
        action={
          <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-warning/30 px-4 text-sm font-semibold text-warning">
            <Clock3 className="size-4" aria-hidden="true" />
            {requests.length} <Trans>en attente</Trans>
          </span>
        }
      />
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Résumé des demandes">
        <MetricCard label={<Trans>En attente</Trans>} value={requests.length} />
        <MetricCard label={<Trans>Approuvées</Trans>} value={approvedCount} />
        <MetricCard label={<Trans>Refusées</Trans>} value={rejectedCount} />
      </section>
      <div className="flex items-center gap-2 border-b border-border">
        <button type="button" onClick={() => setView('pending')} className={cn('border-b-2 px-3 py-3 text-sm font-semibold transition-colors', view === 'pending' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
          <Trans>En attente</Trans> · {requests.length}
        </button>
        <button type="button" onClick={() => setView('in_progress')} className={cn('border-b-2 px-3 py-3 text-sm font-semibold transition-colors', view === 'in_progress' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
          <Trans>Inscriptions en cours</Trans> · {inProgress.length}
        </button>
        <button type="button" onClick={() => setView('processed')} className={cn('border-b-2 px-3 py-3 text-sm font-semibold transition-colors', view === 'processed' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
          <Trans>Traitées</Trans> · {decisions.length}
        </button>
      </div>
      {view === 'pending' && (requests.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-border bg-card/70 px-6 py-16 text-center text-muted-foreground">
          <span className="flex size-12 items-center justify-center rounded-2xl border border-success/30 text-success">
            <Inbox className="size-5" aria-hidden="true" />
          </span>
          <p className="font-medium"><Trans>Aucune demande en attente.</Trans></p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} />
          ))}
        </ul>
      ))}
      {view === 'in_progress' && <InProgressList users={inProgress} />}
      {view === 'processed' && <section className="flex flex-col gap-3 pt-2">
        <div className="flex items-center gap-2">
          <History className="size-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-lg font-semibold"><Trans>Historique des validations</Trans></h2>
        </div>
        {decisions.length === 0 ? (
          <p className="rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
            <Trans>Aucune décision enregistrée pour le moment.</Trans>
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {decisions.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{entry.action === 'user.approve' ? <Trans>Demande approuvée</Trans> : <Trans>Demande refusée</Trans>}</p>
                  <time dateTime={entry.createdAt} className="mt-0.5 block text-xs text-muted-foreground">{formatDateTime(entry.createdAt, i18n.locale)}</time>
                </div>
                <button type="button" onClick={() => setSelectedUserId(entry.targetId)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary"><Trans>Voir le profil</Trans></button>
              </li>
            ))}
          </ul>
        )}
      </section>}
      {selectedUserId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={() => setSelectedUserId(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="processed-profile-title" className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground"><Trans>Profil traité</Trans></p><h2 id="processed-profile-title" className="mt-1 text-lg font-semibold">{selectedUser.data === null ? <Trans>Compte supprimé</Trans> : selectedUser.data?.fullName || selectedUser.data?.email || <Trans>Chargement…</Trans>}</h2></div>
              <button type="button" onClick={() => setSelectedUserId(null)} className="rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><Trans>Fermer</Trans></button>
            </div>
            {selectedUser.isError || selectedUser.data === null ? (
              <p className="mt-5 rounded-xl border border-destructive/30 px-4 py-3 text-sm text-destructive"><Trans>Ce compte a été supprimé depuis la décision : son profil n’est plus disponible.</Trans></p>
            ) : selectedUser.data ? (
              <dl className="mt-5 grid gap-4 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground"><Trans>Adresse e-mail</Trans></dt><dd className="mt-1 break-all font-medium">{selectedUser.data.email}</dd></div>
                <div><dt className="text-xs text-muted-foreground"><Trans>Statut</Trans></dt><dd className="mt-1 font-medium"><AdminStatusBadge status={selectedUser.data.status} accountStatus={selectedUser.data.accountStatus} /></dd></div>
                <div><dt className="text-xs text-muted-foreground"><Trans>Fonction</Trans></dt><dd className="mt-1 font-medium">{selectedUser.data.profession ? i18n._(PROFESSION_LABELS[selectedUser.data.profession]) : '—'}</dd></div>
                <div><dt className="text-xs text-muted-foreground"><Trans>Établissement</Trans></dt><dd className="mt-1 font-medium">{selectedUser.data.organization || '—'}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground"><Trans>Usage prévu</Trans></dt><dd className="mt-1 whitespace-pre-line font-medium">{selectedUser.data.intendedUse || '—'}</dd></div>
              </dl>
            ) : <p className="mt-5 text-sm text-muted-foreground"><Trans>Chargement…</Trans></p>}
          </section>
        </div>
      )}
    </section>
  )
}

function RequestCard({ request }: { request: AccessRequest }) {
  const { i18n } = useLingui()
  const decision = useAccessDecision()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const name = request.fullName || request.email
  const submit = (choice: 'approve' | 'reject') => decision.submit(request, choice, reason)

  const submittedOn = new Date(request.createdAt).toLocaleDateString(i18n.locale, { dateStyle: 'long' })

  return (
    <li className="group flex flex-col gap-5 rounded-[22px] border border-border/80 bg-card p-5 shadow-sm transition-all hover:border-primary/25 hover:shadow-elevated sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-border text-sm font-semibold text-primary">
            {getInitials(name)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold tracking-tight">{name}</p>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{request.email}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 px-2.5 py-1 text-xs font-medium text-warning">
          <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
          <Trans>En attente</Trans>
        </span>
      </div>
      <dl className="grid gap-3 rounded-2xl border border-border/70 p-4 text-sm sm:grid-cols-2 sm:gap-x-8 sm:gap-y-4 sm:p-5">
        <div className="min-w-0">
          <dt className="text-xs font-medium text-faint"><Trans>Fonction</Trans></dt>
          <dd className="mt-1 font-medium">{request.profession ? i18n._(PROFESSION_LABELS[request.profession]) : '—'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-medium text-faint"><Trans>Établissement</Trans></dt>
          <dd className="mt-1 truncate font-medium">{request.organization ?? '—'}</dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs font-medium text-faint"><Trans>Usage prévu</Trans></dt>
          <dd className="mt-1 whitespace-pre-line leading-relaxed">{request.intendedUse || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-faint"><Trans>Demande du</Trans></dt>
          <dd className="mt-1 font-medium">{submittedOn}</dd>
        </div>
      </dl>
      {rejecting ? (
        <div className="flex flex-col gap-3 border-t border-border/80 pt-4">
          <label className="flex flex-col gap-2 text-sm font-medium">
            <Trans>Motif du refus (envoyé au demandeur, facultatif)</Trans>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={1000}
              className={cn(inputClass, 'h-auto min-h-[72px] py-3 font-normal')}
            />
          </label>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="destructive" disabled={decision.isPending} onClick={() => submit('reject')}>
              <X aria-hidden="true" />
              <Trans>Confirmer le refus</Trans>
            </Button>
            <Button variant="outline" disabled={decision.isPending} onClick={() => setRejecting(false)}>
              <Trans>Annuler</Trans>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2.5 border-t border-border/80 pt-4">
          <Button disabled={decision.isPending} onClick={() => submit('approve')}>
            <Check aria-hidden="true" />
            <Trans>Approuver</Trans>
          </Button>
          <Button variant="outline" disabled={decision.isPending} onClick={() => setRejecting(true)}>
            <Trans>Refuser…</Trans>
          </Button>
        </div>
      )}
    </li>
  )
}

/** Sign-ups the user has not finished: who must act is the user, so the admin only sees the step and the date. */
function InProgressList({ users }: { users: AdminUser[] }) {
  const { i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/requests' })
  if (users.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
        <Trans>Aucune inscription en cours.</Trans>
      </p>
    )
  }
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        <Trans>
          Ces personnes doivent encore confirmer leur adresse e-mail. Leur demande passera dans « En attente » dès la
          confirmation, et vous serez prévenu par e-mail.
        </Trans>
      </p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {users.map((user) => (
          <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <Link to="/$lang/admin/users/$userId" params={{ lang, userId: user.id }} className="block truncate text-sm font-medium hover:text-primary hover:underline">
                {user.fullName || user.email}
              </Link>
              <p className="mt-0.5 text-xs text-muted-foreground">
                <Trans>Inscrit le {formatDateTime(user.createdAt, i18n.locale)}</Trans>
              </p>
            </div>
            <AdminStatusBadge status={user.status} accountStatus={user.accountStatus} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}
