import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import { ArrowLeft, Ban, Save, Trash2, UserRoundCheck } from 'lucide-react'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { PROFESSIONS } from '@/shared/api/contracts'
import type { AdminUserDetails as AdminUserDetailsType, ApiErrorCode } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { Button } from '@/shared/components/ui/button'
import { useParams } from '@tanstack/react-router'
import { AdminPageHeading, AdminStatusBadge, formatDateTime } from './AdminUi'
import { adminUserQuery, useDeleteAdminUser, useSetAdminUserStatus, useUpdateAdminUser } from '../hooks'

export function AdminUserDetailsPage() {
  const { t, i18n } = useLingui()
  const { userId, lang } = useParams({ from: '/$lang/admin/users/$userId' })
  const navigate = useNavigate()
  const { data: user } = useSuspenseQuery(adminUserQuery(userId))
  const update = useUpdateAdminUser()
  const changeStatus = useSetAdminUserStatus()
  const remove = useDeleteAdminUser()
  const [fullName, setFullName] = useState('')
  const [profession, setProfession] = useState<AdminUserDetailsType['profession']>(null)
  const [organization, setOrganization] = useState('')
  const [quota, setQuota] = useState('')

  useEffect(() => {
    if (!user) return
    setFullName(user.fullName)
    setProfession(user.profession)
    setOrganization(user.organization ?? '')
    setQuota(user.dailyQuotaOverride === null ? '' : String(user.dailyQuotaOverride))
  }, [user])

  if (!user) return null

  const currentUser = user

  function showError(code: ApiErrorCode) {
    toast.error(i18n._(errorMessage(new ApiError(code, 400))))
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedQuota = quota.trim() === '' ? null : Number(quota)
    if (parsedQuota !== null && (!Number.isInteger(parsedQuota) || parsedQuota < 0 || parsedQuota > 100_000)) {
      toast.error(t`Le quota doit être un entier positif ou vide.`)
      return
    }
    update.mutate(
      { id: currentUser.id, fullName: fullName.trim(), profession, organization: organization.trim() || null, dailyQuotaOverride: parsedQuota },
      {
        onSuccess: (result) => {
          if (!result.ok) return showError(result.code)
          toast.success(t`Compte mis à jour.`)
        },
        onError: () => toast.error(i18n._(errorMessage(null))),
      },
    )
  }

  function setStatus(status: 'suspend' | 'activate') {
    const message = status === 'suspend'
      ? t`Suspendre ce compte ? L’utilisateur ne pourra plus se connecter.`
      : t`Réactiver ce compte ?`
    if (!window.confirm(message)) return
    changeStatus.mutate(
      { id: currentUser.id, status },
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
    remove.mutate(currentUser.id, {
      onSuccess: async (result) => {
        if (!result.ok) return showError(result.code)
        toast.success(t`Compte supprimé.`)
        await navigate({ to: '/$lang/admin/users', params: { lang } })
      },
      onError: () => toast.error(i18n._(errorMessage(null))),
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeading
        title={<Trans>Fiche utilisateur</Trans>}
        description={<span className="break-all">{user.email}</span>}
        action={
          <Link
            to="/$lang/admin/users"
            params={{ lang }}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <Trans>Retour aux utilisateurs</Trans>
          </Link>
        }
      />

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <p className="break-all text-sm font-medium">{user.email}</p>
            <p className="mt-1 text-xs text-muted-foreground">{user.role === 'admin' ? t`Administrateur` : t`Utilisateur`}</p>
          </div>
          <AdminStatusBadge status={user.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          {user.status === 'active' || user.status === 'inactive' ? (
            <Button type="button" variant="outline" disabled={changeStatus.isPending} onClick={() => setStatus('suspend')}>
              <Ban aria-hidden="true" />
              <Trans>Suspendre</Trans>
            </Button>
          ) : user.status === 'suspended' ? (
            <Button type="button" variant="outline" disabled={changeStatus.isPending} onClick={() => setStatus('activate')}>
              <UserRoundCheck aria-hidden="true" />
              <Trans>Réactiver</Trans>
            </Button>
          ) : null}
          <Button type="button" variant="destructive" disabled={remove.isPending} onClick={deleteUser}>
            <Trash2 aria-hidden="true" />
            <Trans>Supprimer</Trans>
          </Button>
        </div>
      </section>

      <form onSubmit={save} className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="mb-5 text-lg font-semibold"><Trans>Informations du compte</Trans></h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              <Trans>Nom complet</Trans>
              <input value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={255} required className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              <Trans>Adresse e-mail</Trans>
              <input value={user.email} readOnly className="min-h-11 rounded-lg border border-input bg-muted px-3 font-normal text-muted-foreground" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              <Trans>Fonction</Trans>
              <select
                value={profession ?? ''}
                onChange={(event) => setProfession((event.target.value || null) as AdminUserDetailsType['profession'])}
                className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal"
              >
                <option value="">{t`Non renseignée`}</option>
                {PROFESSIONS.map((value) => (
                  <option key={value} value={value}>{i18n._(PROFESSION_LABELS[value])}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              <Trans>Établissement</Trans>
              <input value={organization} onChange={(event) => setOrganization(event.target.value)} maxLength={255} className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium sm:max-w-xs">
              <Trans>Quota journalier personnalisé</Trans>
              <input
                type="number"
                min={0}
                max={100_000}
                step={1}
                value={quota}
                onChange={(event) => setQuota(event.target.value)}
                placeholder={t`Quota par défaut`}
                className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal"
              />
              <span className="text-xs font-normal text-muted-foreground"><Trans>Laisser vide pour utiliser le quota global.</Trans></span>
            </label>
          </div>
          <Button type="submit" className="mt-6" disabled={update.isPending}>
            <Save aria-hidden="true" />
            {update.isPending ? <Trans>Enregistrement…</Trans> : <Trans>Enregistrer les modifications</Trans>}
          </Button>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="mb-5 text-lg font-semibold"><Trans>Historique du compte</Trans></h2>
          <dl className="grid gap-4 text-sm">
            <div>
              <dt className="text-muted-foreground"><Trans>Inscription</Trans></dt>
              <dd className="mt-1 font-medium">{formatDateTime(user.createdAt, i18n.locale)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground"><Trans>E-mail confirmé</Trans></dt>
              <dd className="mt-1 font-medium">{formatDateTime(user.emailVerifiedAt, i18n.locale)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground"><Trans>Dernière connexion</Trans></dt>
              <dd className="mt-1 font-medium">{formatDateTime(user.lastLoginAt, i18n.locale)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground"><Trans>Sessions démarrées</Trans></dt>
              <dd className="mt-1 font-medium tabular-nums">{i18n.number(user.loginCount)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground"><Trans>Usage prévu</Trans></dt>
              <dd className="mt-1 whitespace-pre-line font-medium">{user.intendedUse || '—'}</dd>
            </div>
            {user.rejectionReason && (
              <div>
                <dt className="text-muted-foreground"><Trans>Motif de refus</Trans></dt>
                <dd className="mt-1 whitespace-pre-line font-medium">{user.rejectionReason}</dd>
              </div>
            )}
          </dl>
        </section>
      </form>
    </div>
  )
}
