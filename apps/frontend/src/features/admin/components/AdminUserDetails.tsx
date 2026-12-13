import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { toast } from 'sonner'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { ProfileAvatar } from '@/features/assistant/components/ProfileSettings'
import type { AdminUserDetails as AdminUserDetailsType, ApiErrorCode } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { auditAction } from '../audit-actions'
import { adminSettingsQuery, adminUserQuery, useDeleteAdminUser, useSetAdminUserStatus, useUpdateAdminUser, userAuditQuery } from '../hooks'
import { StatusTag, formatDate, formatDateTime, formatRelative, initialsOf } from './AdminUi'

/** User window of the mock-up, centred over the list: who the person is, what they do, the life of the account. */
export function AdminUserDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { t } = useLingui()
  const user = useQuery(adminUserQuery(userId))
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="gx-veil" />
        <DialogPrimitive.Content className="gx-layer gx-modal" aria-describedby={undefined}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid var(--gx-line-soft)' }}>
            <span style={{ fontSize: 13, color: 'var(--gx-muted)' }}><Trans>Profil utilisateur</Trans></span>
            <DialogPrimitive.Close
              aria-label={t`Fermer la fiche`}
              style={{ width: 34, height: 34, border: '1px solid var(--gx-line)', borderRadius: 9, background: 'var(--gx-surface)', color: 'var(--gx-muted)', fontSize: 18, lineHeight: 1 }}
            >
              ×
            </DialogPrimitive.Close>
          </div>
          {user.data ? (
            <UserDetails user={user.data} onDeleted={onClose} />
          ) : (
            <div style={{ padding: '40px 22px', textAlign: 'center', fontSize: 13.5, color: 'var(--gx-muted)' }}>
              {user.isPending && <span role="status"><Trans>Chargement de la fiche…</Trans></span>}
              {user.isError && <span role="alert" style={{ color: 'var(--gx-red-text)' }}><Trans>La fiche n’a pas pu être chargée. Réessayez dans un instant.</Trans></span>}
              {user.isSuccess && (
                <>
                  <DialogPrimitive.Title style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 650, color: 'var(--gx-ink)' }}><Trans>Compte introuvable</Trans></DialogPrimitive.Title>
                  <Trans>Ce compte n’existe plus : il a peut-être été supprimé.</Trans>
                </>
              )}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function UserDetails({ user, onDeleted }: { user: AdminUserDetailsType; onDeleted: () => void }) {
  const { t, i18n } = useLingui()
  const name = user.fullName.trim() || user.email
  const job = user.profession ? i18n._(PROFESSION_LABELS[user.profession]) : null
  const last = user.online ? t`Maintenant` : user.lastActivityAt ? formatRelative(user.lastActivityAt, i18n.locale) : t`Jamais`
  const stats: Array<[ReactNode, string]> = [
    [<Trans key="q">Questions (30 j)</Trans>, i18n.number(user.recentQuestionCount)],
    [<Trans key="s">Connexions</Trans>, i18n.number(user.loginCount)],
    [<Trans key="l">Dernière activité</Trans>, last],
  ]
  const account: Array<[ReactNode, ReactNode]> = [
    [<Trans key="c">Inscription</Trans>, formatDate(user.createdAt, i18n.locale)],
    [<Trans key="v">Validation</Trans>, user.approvedAt ? formatDate(user.approvedAt, i18n.locale) : user.status === 'rejected' ? t`Refusée` : t`En attente`],
    [<Trans key="ll">Dernière connexion</Trans>, user.lastLoginAt ? formatDateTime(user.lastLoginAt, i18n.locale) : t`Jamais`],
  ]

  return (
    <>
      <div className="gx-noscroll" style={{ flex: 1, overflowY: 'auto', padding: '22px 22px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' }}>
          <ProfileAvatar avatar={user.avatar} fallback={initialsOf(name)} className="size-[88px] text-[28px]" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <DialogPrimitive.Title style={{ margin: 0, fontSize: 20, fontWeight: 650, overflowWrap: 'anywhere' }}>{name}</DialogPrimitive.Title>
            {job && <span style={{ fontSize: 13.5, color: 'var(--gx-text)' }}>{job}</span>}
            {user.organization && <span style={{ fontSize: 13, color: 'var(--gx-muted)' }}>{user.organization}</span>}
          </div>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            <StatusTag status={user.status} accountStatus={user.accountStatus} />
            <span className={`gx-tag ${user.online ? 'gx-tag-green' : 'gx-tag-grey'}`}>
              <span className={user.online ? 'gx-dot-online' : 'gx-dot-offline'} aria-hidden="true" />
              {user.online ? <Trans>En ligne</Trans> : <Trans>Hors ligne</Trans>}
            </span>
          </span>
        </div>
        {user.accountStatus === 'pending_activation' && (
          <p role="status" style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--gx-muted)', background: 'var(--gx-surface-alt)', border: '1px solid var(--gx-line-soft)', borderRadius: 10, padding: '10px 12px' }}>
            <Trans>Compte validé : l’utilisateur n’a pas encore cliqué sur le lien d’activation reçu par e-mail.</Trans>
          </p>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {stats.map(([label, value], index) => (
            <div key={index} style={{ border: '1px solid var(--gx-line-soft)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'center' }}>
              <span className="gx-num" style={{ fontSize: 18, fontWeight: 650 }}>{value}</span>
              <span style={{ fontSize: 11.5, color: 'var(--gx-muted)' }}>{label}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '8px 24px' }}>
          <section aria-labelledby="p-info" style={{ display: 'flex', flexDirection: 'column' }}>
            <h3 id="p-info" className="gx-h3"><Trans>Profil</Trans></h3>
            <div className="gx-modal-row"><span><Trans>Nom complet</Trans></span><span>{user.fullName.trim() || '—'}</span></div>
            <div className="gx-modal-row"><span><Trans>Fonction</Trans></span><span>{job ?? '—'}</span></div>
            <div className="gx-modal-row"><span><Trans>Établissement</Trans></span><span>{user.organization ?? '—'}</span></div>
            <div className="gx-modal-row">
              <span><Trans>E-mail</Trans></span>
              <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                <span>{user.email}</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: user.emailVerifiedAt ? 'var(--gx-green-text)' : 'var(--gx-orange-text)' }}>
                  {user.emailVerifiedAt ? <Trans>Adresse vérifiée</Trans> : <Trans>Adresse non vérifiée</Trans>}
                </span>
              </span>
            </div>
            {user.intendedUse && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 0', borderTop: '1px solid var(--gx-line-soft)', fontSize: 13.5 }}>
                <span style={{ color: 'var(--gx-muted)' }}><Trans>Usage prévu</Trans></span>
                <p style={{ margin: 0, lineHeight: 1.55, color: 'var(--gx-text)', whiteSpace: 'pre-line' }}>{user.intendedUse}</p>
              </div>
            )}
          </section>
          <section aria-labelledby="p-acc" style={{ display: 'flex', flexDirection: 'column' }}>
            <h3 id="p-acc" className="gx-h3"><Trans>Compte</Trans></h3>
            {account.map(([label, value], index) => (
              <div key={index} className="gx-modal-row"><span>{label}</span><span>{value}</span></div>
            ))}
            {user.rejectionReason && (
              <div className="gx-modal-row"><span><Trans>Motif du refus</Trans></span><span>{user.rejectionReason}</span></div>
            )}
          </section>
        </div>
        {user.accountStatus === 'active' && <QuotaForm user={user} />}
        <History userId={user.id} />
      </div>
      <UserActions user={user} onDeleted={onDeleted} />
    </>
  )
}

/** Personal daily quota; the global one comes from the settings page. */
function QuotaForm({ user }: { user: AdminUserDetailsType }) {
  const { t, i18n } = useLingui()
  const update = useUpdateAdminUser()
  const fallback = useQuery(adminSettingsQuery).data?.defaultDailyQuota
  const [quota, setQuota] = useState('')

  useEffect(() => setQuota(user.dailyQuotaOverride === null ? '' : String(user.dailyQuotaOverride)), [user.dailyQuotaOverride])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = quota.trim() === '' ? null : Number(quota)
    if (parsed !== null && (!Number.isInteger(parsed) || parsed < 0 || parsed > 100_000)) {
      toast.error(t`Le quota doit être un entier positif ou vide.`)
      return
    }
    update.mutate(
      { id: user.id, dailyQuotaOverride: parsed },
      {
        onSuccess: (result) => {
          if (!result.ok) return toast.error(i18n._(errorMessage(new ApiError(result.code, 400))))
          toast.success(t`Quota enregistré.`)
        },
        onError: () => toast.error(i18n._(errorMessage(null))),
      },
    )
  }

  return (
    <form onSubmit={save} aria-labelledby="p-quota" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h3 id="p-quota" className="gx-h3" style={{ margin: 0 }}><Trans>Quota de questions</Trans></h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <label htmlFor="p-quota-input" style={{ fontSize: 13.5, flex: '1 1 200px' }}>
          <Trans>Questions par jour pour ce compte</Trans>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--gx-muted)' }}>
            {fallback === undefined ? <Trans>Vide : quota global.</Trans> : <Trans>Vide : quota global ({fallback} par jour).</Trans>}
          </span>
        </label>
        <input id="p-quota-input" className="gx-input" type="number" min={0} max={100_000} step={1} value={quota} placeholder={t`Global`} onChange={(event) => setQuota(event.target.value)} style={{ width: 110 }} />
        <button type="submit" className="gx-btn gx-btn-primary" disabled={update.isPending}>
          {update.isPending ? <Trans>Enregistrement…</Trans> : <Trans>Enregistrer</Trans>}
        </button>
      </div>
    </form>
  )
}

function History({ userId }: { userId: string }) {
  const { i18n } = useLingui()
  const history = useQuery(userAuditQuery(userId))
  return (
    <section aria-labelledby="p-hist" style={{ display: 'flex', flexDirection: 'column' }}>
      <h3 id="p-hist" className="gx-h3"><Trans>Historique du compte</Trans></h3>
      {history.isPending && <span className="gx-note" role="status"><Trans>Chargement de l’historique…</Trans></span>}
      {history.isError && <span className="gx-note" role="alert"><Trans>L’historique n’a pas pu être chargé.</Trans></span>}
      {history.data?.items.length === 0 && <span className="gx-note"><Trans>Aucun événement enregistré pour ce compte.</Trans></span>}
      {history.data?.items.map((entry) => {
        const action = auditAction(entry.action)
        // The applicant's own steps need no "by": only an admin's action is attributed.
        const byAdmin = entry.actorId !== null && entry.actorId !== userId && entry.actorEmail
        return (
          <div key={entry.id} className="gx-modal-row">
            <span style={{ color: 'var(--gx-ink)' }}>
              {action ? i18n._(action.label) : entry.action}
              {byAdmin && <span style={{ color: 'var(--gx-muted)' }}> · <Trans>par {entry.actorEmail}</Trans></span>}
            </span>
            <time dateTime={entry.createdAt} style={{ fontWeight: 400, color: 'var(--gx-muted)', whiteSpace: 'nowrap' }}>{formatDateTime(entry.createdAt, i18n.locale)}</time>
          </div>
        )
      })}
    </section>
  )
}

/** Footer actions of the mock-up; each one is confirmed, deleting is irreversible. */
function UserActions({ user, onDeleted }: { user: AdminUserDetailsType; onDeleted: () => void }) {
  const { t, i18n } = useLingui()
  const changeStatus = useSetAdminUserStatus()
  const remove = useDeleteAdminUser()
  const showError = (code: ApiErrorCode) => toast.error(i18n._(errorMessage(new ApiError(code, 400))))
  const canSuspend = user.status === 'active' || user.status === 'inactive'

  function setStatus(status: 'suspend' | 'activate') {
    const message = status === 'suspend' ? t`Suspendre ce compte ? L’utilisateur ne pourra plus se connecter.` : t`Réactiver ce compte ?`
    if (!window.confirm(message)) return
    changeStatus.mutate(
      { id: user.id, status },
      {
        onSuccess: (result) => {
          if (!result.ok) return showError(result.code)
          toast.success(status === 'suspend' ? t`Compte suspendu.` : t`Compte réactivé.`)
        },
        onError: () => toast.error(i18n._(errorMessage(null))),
      },
    )
  }

  function deleteUser() {
    if (!window.confirm(t`Supprimer définitivement ce compte ? Cette action est irréversible.`)) return
    remove.mutate(user.id, {
      onSuccess: (result) => {
        if (!result.ok) return showError(result.code)
        toast.success(t`Compte supprimé.`)
        onDeleted()
      },
      onError: () => toast.error(i18n._(errorMessage(null))),
    })
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '14px 18px', borderTop: '1px solid var(--gx-line-soft)' }}>
      {canSuspend && (
        <button type="button" className="gx-btn" style={{ flex: 1, height: 38 }} disabled={changeStatus.isPending} onClick={() => setStatus('suspend')}>
          <Trans>Suspendre le compte</Trans>
        </button>
      )}
      {user.status === 'suspended' && (
        <button type="button" className="gx-btn gx-btn-primary" style={{ flex: 1, height: 38 }} disabled={changeStatus.isPending} onClick={() => setStatus('activate')}>
          <Trans>Réactiver le compte</Trans>
        </button>
      )}
      {user.accountStatus === 'pending_review' && (
        <LocalizedLink to="/admin/requests" className="gx-btn gx-btn-primary" style={{ flex: 1, height: 38, color: 'var(--gx-on-teal)' }}>
          <Trans>Examiner la demande</Trans>
        </LocalizedLink>
      )}
      <button type="button" className="gx-btn gx-btn-danger" style={{ height: 38 }} disabled={remove.isPending} onClick={deleteUser}>
        <Trans>Supprimer</Trans>
      </button>
    </div>
  )
}
