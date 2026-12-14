import { useState, type ReactNode } from 'react'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import type { AccessRequest, AdminAuditEntry } from '@/shared/api/contracts'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { accessRequestsQuery, adminAuditQuery, adminUserQuery } from '../hooks'
import { Avatar, PageHeader, Seg, StatusTag, formatDateTime, formatRelative } from './AdminUi'
import { useAccessDecision } from './useAccessDecision'

type View = 'pending' | 'done'
// Decisions shown under "processed": each row loads its account, so the list stays short.
const DECISIONS_SHOWN = 20
const DECISION_ACTIONS = new Set(['user.approve', 'user.reject'])

/** Requests screen of the mock-up: the queue on the left, the selected request and its decision on the right. */
export function AccessRequests({ initialId = null }: { initialId?: string | null }) {
  const { t } = useLingui()
  const requests = useSuspenseQuery(accessRequestsQuery).data
  const audit = useSuspenseQuery(adminAuditQuery(100, 0)).data
  const [view, setView] = useState<View>('pending')
  const [selectedId, setSelectedId] = useState<string | null>(initialId)
  const decisions = audit.items.filter((entry) => DECISION_ACTIONS.has(entry.action) && entry.targetId).slice(0, DECISIONS_SHOWN)
  // A decided request leaves the queue: falling back to the first one opens the next request.
  const pending = requests.find((request) => request.id === selectedId) ?? requests[0]
  const decision = decisions.find((entry) => entry.id === selectedId) ?? decisions[0]

  return (
    <>
      <PageHeader
        crumb={<Trans>Comptes / Demandes d’accès</Trans>}
        title={<Trans>Demandes d’accès</Trans>}
        sub={<Trans>Toute adresse e-mail est acceptée : chaque compte est validé à la main. Vérifiez la fonction et l’établissement avant d’ouvrir l’accès.</Trans>}
        right={
          <Seg
            label={t`Filtre`}
            value={view}
            onChange={(value) => { setView(value); setSelectedId(null) }}
            options={[['pending', <Trans key="p">En attente ({requests.length})</Trans>], ['done', <Trans key="d">Traitées</Trans>]]}
          />
        }
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
        <section aria-label={t`Liste des demandes`} style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {view === 'pending'
            ? requests.map((request) => (
                <RequestButton key={request.id} selected={pending?.id === request.id} onSelect={() => setSelectedId(request.id)} name={request.fullName || request.email} sub={request.organization ?? request.email}>
                  <span className="gx-tag gx-tag-orange" style={{ fontSize: 11.5, padding: '2px 9px' }}><Trans>En attente</Trans></span>
                </RequestButton>
              ))
            : decisions.map((entry) => <DecisionButton key={entry.id} entry={entry} selected={decision?.id === entry.id} onSelect={() => setSelectedId(entry.id)} />)}
          {(view === 'pending' ? requests.length : decisions.length) === 0 && (
            <div style={{ background: 'var(--gx-surface)', border: '1px dashed var(--gx-border)', borderRadius: 12, padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--gx-muted)' }}>
              {view === 'pending' ? <Trans>Aucune demande en attente.</Trans> : <Trans>Aucune décision enregistrée pour le moment.</Trans>}
            </div>
          )}
        </section>
        {view === 'pending' && pending && <RequestPanel key={pending.id} request={pending} />}
        {view === 'done' && decision?.targetId && <DecisionPanel key={decision.id} entry={decision} userId={decision.targetId} />}
      </div>
      <p className="gx-foot"><Trans>Valider envoie au demandeur un e-mail avec le lien d’activation ; refuser lui envoie le motif.</Trans></p>
    </>
  )
}

function RequestButton({ name, sub, selected, onSelect, children }: { name: string; sub: string; selected: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: 12, borderRadius: 12, background: 'var(--gx-surface)', textAlign: 'left',
        ...(selected ? { border: '1px solid var(--gx-teal)', boxShadow: '0 0 0 3px var(--gx-teal-soft)' } : { border: '1px solid var(--gx-line)' }),
      }}
    >
      <Avatar name={name} size={36} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--gx-ink)', overflowWrap: 'anywhere' }}>{name}</span>
        <span style={{ fontSize: 12, color: 'var(--gx-muted)', overflowWrap: 'anywhere' }}>{sub}</span>
      </span>
      {children}
    </button>
  )
}

function DecisionButton({ entry, selected, onSelect }: { entry: AdminAuditEntry; selected: boolean; onSelect: () => void }) {
  const { t, i18n } = useLingui()
  const user = useQuery(adminUserQuery(entry.targetId ?? ''))
  const approved = entry.action === 'user.approve'
  const name = user.data ? user.data.fullName || user.data.email : user.isSuccess ? t`Compte supprimé` : '…'
  return (
    <RequestButton selected={selected} onSelect={onSelect} name={name} sub={formatRelative(entry.createdAt, i18n.locale)}>
      <span className={`gx-tag ${approved ? 'gx-tag-green' : 'gx-tag-red'}`} style={{ fontSize: 11.5, padding: '2px 9px' }}>
        {approved ? <Trans>Validée</Trans> : <Trans>Refusée</Trans>}
      </span>
    </RequestButton>
  )
}

function Panel({ name, line, children }: { name: string; line: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby="h-req" className="gx-card" style={{ flex: '999 1 460px' }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <Avatar name={name} size={48} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <h2 id="h-req" style={{ margin: 0, fontSize: 18, fontWeight: 650, overflowWrap: 'anywhere' }}>{name}</h2>
          <span style={{ fontSize: 13, color: 'var(--gx-muted)' }}>{line}</span>
        </div>
      </div>
      {children}
    </section>
  )
}

function InfoBox({ label, value, note }: { label: ReactNode; value: ReactNode; note?: ReactNode }) {
  return (
    <div style={{ border: '1px solid var(--gx-line-soft)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 12, color: 'var(--gx-muted)' }}>{label}</span>
      <span style={{ fontSize: 13.5, fontWeight: 500, overflowWrap: 'anywhere' }}>{value}</span>
      {note && <span style={{ fontSize: 12, color: 'var(--gx-muted)' }}>{note}</span>}
    </div>
  )
}

/** Everything the admin needs to decide; a refusal always carries a reason, sent to the applicant. */
function RequestPanel({ request }: { request: AccessRequest }) {
  const { t, i18n } = useLingui()
  const decision = useAccessDecision({ confirm: false })
  const [reason, setReason] = useState('')
  const name = request.fullName || request.email
  const job = request.profession ? i18n._(PROFESSION_LABELS[request.profession]) : t`Fonction non renseignée`
  const age = formatRelative(request.createdAt, i18n.locale)

  return (
    <Panel name={name} line={<Trans>{job} · demande reçue {age}</Trans>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12 }}>
        <InfoBox
          label={<Trans>Adresse e-mail</Trans>}
          value={request.email}
          note={request.emailVerifiedAt ? <Trans>Adresse vérifiée par lien de confirmation</Trans> : <Trans>Adresse pas encore confirmée</Trans>}
        />
        <InfoBox label={<Trans>Établissement</Trans>} value={request.organization ?? t`Non renseigné`} note={formatDateTime(request.createdAt, i18n.locale)} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--gx-muted)' }}><Trans>Motif de la demande</Trans></span>
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: 'var(--gx-text)', whiteSpace: 'pre-line' }}>
          {request.intendedUse ?? <Trans>Aucun motif indiqué.</Trans>}
        </p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--gx-line-soft)', paddingTop: 14 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 500, color: 'var(--gx-text)' }}>
          <Trans>Motif du refus (envoyé au demandeur, obligatoire pour refuser)</Trans>
          <textarea className="gx-textarea" rows={2} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="gx-btn gx-btn-primary" style={{ height: 38, padding: '0 16px' }} disabled={decision.isPending} onClick={() => decision.submit(request, 'approve')}>
            <Trans>Valider l’accès</Trans>
          </button>
          <button
            type="button"
            className="gx-btn"
            style={{ height: 38, padding: '0 16px', color: reason.trim() ? 'var(--gx-red-text)' : 'var(--gx-grey-dot)' }}
            disabled={decision.isPending || !reason.trim()}
            onClick={() => decision.submit(request, 'reject', reason.trim())}
          >
            <Trans>Refuser</Trans>
          </button>
        </div>
      </div>
    </Panel>
  )
}

/** A past decision and where the account stands now. */
function DecisionPanel({ entry, userId }: { entry: AdminAuditEntry; userId: string }) {
  const { t, i18n } = useLingui()
  const user = useQuery(adminUserQuery(userId))
  const approved = entry.action === 'user.approve'
  const when = formatDateTime(entry.createdAt, i18n.locale)
  if (user.isPending) {
    return <section className="gx-card" style={{ flex: '999 1 460px' }}><span className="gx-note" role="status"><Trans>Chargement…</Trans></span></section>
  }
  const account = user.data
  const name = account ? account.fullName || account.email : t`Compte supprimé`
  return (
    <Panel name={name} line={approved ? <Trans>Validée le {when}</Trans> : <Trans>Refusée le {when}</Trans>}>
      {account && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12 }}>
          <InfoBox label={<Trans>Adresse e-mail</Trans>} value={account.email} />
          <InfoBox label={<Trans>Statut actuel</Trans>} value={<StatusTag status={account.status} accountStatus={account.accountStatus} />} />
        </div>
      )}
      <div
        style={{
          fontSize: 13.5, fontWeight: 500, borderRadius: 10, padding: 12,
          ...(approved ? { background: 'var(--gx-green-soft)', color: 'var(--gx-green-text)' } : { background: 'var(--gx-red-soft)', color: 'var(--gx-red-text)' }),
        }}
      >
        {approved ? <Trans>Accès validé : un e-mail d’activation a été envoyé.</Trans> : <Trans>Demande refusée : le demandeur a été prévenu par e-mail.</Trans>}
        {!approved && account?.rejectionReason && <span style={{ display: 'block', fontWeight: 400, marginTop: 4 }}>{account.rejectionReason}</span>}
      </div>
      {account && (
        <LocalizedLink to="/admin/users" search={{ user: account.id }} style={{ fontSize: 13, fontWeight: 500 }}>
          <Trans>Ouvrir la fiche du compte</Trans>
        </LocalizedLink>
      )}
    </Panel>
  )
}
