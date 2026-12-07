import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Ban,
  Check,
  Clock3,
  Ellipsis,
  Info,
  LogIn,
  MailCheck,
  Save,
  Trash2,
  UserRoundCheck,
  UserRoundPen,
  UserRoundX,
} from 'lucide-react'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import type { AdminAuditEntry, AdminUserDetails as AdminUserDetailsType, ApiErrorCode } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { ProfileAvatar } from '@/features/assistant/components/ProfileSettings'
import { cn } from '@/lib/utils'
import { adminUserQuery, useDeleteAdminUser, useSetAdminUserStatus, useUpdateAdminUser, userAuditQuery } from '../hooks'
import { AdminStatusBadge, PersonalEmailBadge, formatDate, formatDateTime, formatRelative } from './AdminUi'
import { useAccessDecision } from './useAccessDecision'

/** User page: who the person is (header), what they filled in, what they do, and the life of the account. */
export function AdminUserDetailsPage() {
  const { userId, lang } = useParams({ from: '/$lang/admin/users/$userId' })
  const { data: user } = useSuspenseQuery(adminUserQuery(userId))
  if (!user) return null

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/$lang/admin/users"
        params={{ lang }}
        className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg pr-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex size-8 items-center justify-center rounded-full border border-border bg-card">
          <ArrowLeft className="size-4" aria-hidden="true" />
        </span>
        <Trans>Utilisateurs</Trans>
      </Link>
      <UserHeader user={user} />
      <AccountStep user={user} />
      <Tabs defaultValue="profile" className="gap-5">
        <TabsList variant="line" className="h-auto w-full justify-start gap-4 border-b border-border pb-1">
          <TabsTrigger value="profile" className="flex-none px-1 pb-2"><Trans>Profil</Trans></TabsTrigger>
          <TabsTrigger value="activity" className="flex-none px-1 pb-2"><Trans>Activité</Trans></TabsTrigger>
          <TabsTrigger value="history" className="flex-none px-1 pb-2"><Trans>Historique</Trans></TabsTrigger>
        </TabsList>
        <TabsContent value="profile"><ProfileTab user={user} /></TabsContent>
        <TabsContent value="activity"><ActivityTab user={user} /></TabsContent>
        <TabsContent value="history"><HistoryTab user={user} /></TabsContent>
      </Tabs>
    </div>
  )
}

function UserHeader({ user }: { user: AdminUserDetailsType }) {
  const { i18n } = useLingui()
  const context = [user.email, user.profession && i18n._(PROFESSION_LABELS[user.profession]), user.organization].filter(Boolean)
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="flex min-w-0 items-center gap-4">
        <ProfileAvatar
          avatar={user.avatar}
          fallback={(user.fullName.trim() || user.email).slice(0, 2).toUpperCase()}
          className="size-16 shrink-0 text-lg"
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-all text-2xl font-semibold tracking-[-0.03em]">{user.fullName || user.email}</h1>
            <AdminStatusBadge status={user.status} accountStatus={user.accountStatus} />
            {user.personalEmail && <PersonalEmailBadge />}
          </div>
          <p className="mt-1 break-all text-sm text-muted-foreground">{context.join(' · ')}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {user.role === 'admin' ? <Trans>Administrateur</Trans> : <Trans>Utilisateur</Trans>}
            {' · '}
            <Trans>Demande envoyée le {formatDate(user.createdAt, i18n.locale)}</Trans>
          </p>
        </div>
      </div>
      <UserActions user={user} />
    </section>
  )
}

/** Suspend and delete stay in a menu: rare, consequential actions are one click further than the page content. */
function UserActions({ user }: { user: AdminUserDetailsType }) {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/users/$userId' })
  const navigate = useNavigate()
  const changeStatus = useSetAdminUserStatus()
  const remove = useDeleteAdminUser()

  if (user.role === 'admin') {
    // Single-admin platform: removing or suspending this account would lock everyone out of the back office.
    return (
      <p className="max-w-xs text-xs text-muted-foreground">
        <Trans>Compte administrateur : il ne peut être ni suspendu ni supprimé.</Trans>
      </p>
    )
  }

  const showError = (code: ApiErrorCode) => toast.error(i18n._(errorMessage(new ApiError(code, 400))))
  const canSuspend = user.status === 'active' || user.status === 'inactive'

  function setStatus(status: 'suspend' | 'activate') {
    const message =
      status === 'suspend' ? t`Suspendre ce compte ? L’utilisateur ne pourra plus se connecter.` : t`Réactiver ce compte ?`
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
      onSuccess: async (result) => {
        if (!result.ok) return showError(result.code)
        toast.success(t`Compte supprimé.`)
        await navigate({ to: '/$lang/admin/users', params: { lang } })
      },
      onError: () => toast.error(i18n._(errorMessage(null))),
    })
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      {user.status === 'suspended' && (
        <Button type="button" variant="outline" disabled={changeStatus.isPending} onClick={() => setStatus('activate')}>
          <UserRoundCheck aria-hidden="true" />
          <Trans>Réactiver</Trans>
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" aria-label={t`Actions sur le compte`}>
            <Ellipsis aria-hidden="true" />
            <Trans>Actions</Trans>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {canSuspend && (
            <DropdownMenuItem disabled={changeStatus.isPending} onSelect={() => setStatus('suspend')}>
              <Ban aria-hidden="true" />
              <Trans>Suspendre le compte</Trans>
            </DropdownMenuItem>
          )}
          {user.status === 'suspended' && (
            <DropdownMenuItem disabled={changeStatus.isPending} onSelect={() => setStatus('activate')}>
              <UserRoundCheck aria-hidden="true" />
              <Trans>Réactiver le compte</Trans>
            </DropdownMenuItem>
          )}
          {(canSuspend || user.status === 'suspended') && <DropdownMenuSeparator />}
          <DropdownMenuItem variant="destructive" disabled={remove.isPending} onSelect={deleteUser}>
            <Trash2 aria-hidden="true" />
            <Trans>Supprimer le compte…</Trans>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** Who must act next on a waiting account: the admin (decision) or the user (activation link). */
function AccountStep({ user }: { user: AdminUserDetailsType }) {
  const decision = useAccessDecision()
  if (user.accountStatus === 'pending_review') {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-card p-5">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Clock3 className="size-4 text-warning" aria-hidden="true" />
          <Trans>La demande d’accès attend votre décision.</Trans>
        </p>
        <div className="flex flex-wrap gap-2">
          <LocalizedLink
            to="/admin/requests"
            className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Trans>Refuser avec un motif…</Trans>
          </LocalizedLink>
          <Button type="button" disabled={decision.isPending} onClick={() => decision.submit(user, 'approve')}>
            <Check aria-hidden="true" />
            <Trans>Valider</Trans>
          </Button>
        </div>
      </section>
    )
  }
  if (user.accountStatus !== 'pending_activation') return null
  return (
    <section className="flex items-start gap-2 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground" role="status">
      <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>
        <Trans>
          Compte validé. L’utilisateur n’a pas encore cliqué sur le lien d’activation reçu par e-mail : il pourra se
          connecter dès ce clic.
        </Trans>
      </p>
    </section>
  )
}

function ProfileTab({ user }: { user: AdminUserDetailsType }) {
  const { i18n } = useLingui()
  const incomplete = !user.fullName.trim() && !user.profession && !user.organization
  const fields: { label: ReactNode; value: string | null }[] = [
    { label: <Trans>Nom complet</Trans>, value: user.fullName.trim() || null },
    { label: <Trans>Adresse e-mail</Trans>, value: user.email },
    { label: <Trans>Fonction</Trans>, value: user.profession && i18n._(PROFESSION_LABELS[user.profession]) },
    { label: <Trans>Établissement</Trans>, value: user.organization },
  ]
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
      {incomplete && user.accountStatus === 'active' && (
        <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground" role="status">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <Trans>Profil pas encore complété : l’utilisateur n’a renseigné ni son nom, ni sa fonction, ni son établissement.</Trans>
        </p>
      )}
      <dl className="grid gap-x-8 gap-y-5 text-sm sm:grid-cols-2">
        {fields.map((field, index) => (
          <div key={index} className="min-w-0">
            <dt className="text-xs font-medium text-muted-foreground">{field.label}</dt>
            <dd className={cn('mt-1 break-words', field.value ? 'font-medium' : 'italic text-faint')}>
              {field.value ?? <Trans>Non renseigné</Trans>}
            </dd>
          </div>
        ))}
        {user.intendedUse && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-muted-foreground"><Trans>Usage prévu</Trans></dt>
            <dd className="mt-1 whitespace-pre-line">{user.intendedUse}</dd>
          </div>
        )}
        {user.rejectionReason && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-muted-foreground"><Trans>Motif du refus</Trans></dt>
            <dd className="mt-1 whitespace-pre-line">{user.rejectionReason}</dd>
          </div>
        )}
      </dl>
      <p className="flex items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
        <Info className="size-3.5 shrink-0" aria-hidden="true" />
        <Trans>L’utilisateur gère ces informations et sa photo depuis son profil ; vous ne pouvez que les consulter.</Trans>
      </p>
    </section>
  )
}

function ActivityTab({ user }: { user: AdminUserDetailsType }) {
  const { t, i18n } = useLingui()
  const update = useUpdateAdminUser()
  const [quota, setQuota] = useState('')

  useEffect(() => {
    setQuota(user.dailyQuotaOverride === null ? '' : String(user.dailyQuotaOverride))
  }, [user.dailyQuotaOverride])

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
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <section className="grid gap-3 sm:grid-cols-2">
        <Stat
          label={<Trans>Dernière connexion</Trans>}
          value={user.lastLoginAt ? formatRelative(user.lastLoginAt, i18n.locale) : t`Jamais`}
          detail={user.lastLoginAt ? formatDateTime(user.lastLoginAt, i18n.locale) : undefined}
        />
        <Stat label={<Trans>Sessions démarrées</Trans>} value={i18n.number(user.loginCount)} />
      </section>
      <form onSubmit={save} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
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
        <Button type="submit" className="w-fit" disabled={update.isPending}>
          <Save aria-hidden="true" />
          {update.isPending ? <Trans>Enregistrement…</Trans> : <Trans>Enregistrer le quota</Trans>}
        </Button>
      </form>
    </div>
  )
}

function Stat({ label, value, detail }: { label: ReactNode; value: string; detail?: string }) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div>
        <p className="text-2xl font-semibold tabular-nums tracking-[-0.03em]">{value}</p>
        {detail && <p className="mt-1 text-xs text-faint">{detail}</p>}
      </div>
    </div>
  )
}

type EventStyle = { label: MessageDescriptor; icon: ReactNode; tone: 'success' | 'warning' | 'danger' | 'neutral' }

/** Journal actions as a reader says them; unknown actions fall back to their raw code. */
const EVENTS: Record<string, EventStyle> = {
  'user.register': { label: msg`Demande d’accès envoyée`, icon: <LogIn />, tone: 'neutral' },
  'user.verify_email': { label: msg`Adresse e-mail confirmée`, icon: <MailCheck />, tone: 'neutral' },
  'user.approve': { label: msg`Demande validée`, icon: <Check />, tone: 'success' },
  'user.auto_approve': { label: msg`Validée automatiquement (établissement autorisé)`, icon: <Check />, tone: 'success' },
  'user.activate': { label: msg`Compte activé par l’utilisateur`, icon: <UserRoundCheck />, tone: 'success' },
  'user.reject': { label: msg`Demande refusée`, icon: <UserRoundX />, tone: 'danger' },
  'user.suspend': { label: msg`Compte suspendu`, icon: <Ban />, tone: 'danger' },
  'user.reactivate': { label: msg`Compte réactivé`, icon: <UserRoundCheck />, tone: 'success' },
  'user.update': { label: msg`Réglages du compte modifiés`, icon: <UserRoundPen />, tone: 'neutral' },
  'user.reset_password': { label: msg`Mot de passe réinitialisé`, icon: <UserRoundPen />, tone: 'neutral' },
}

function HistoryTab({ user }: { user: AdminUserDetailsType }) {
  const history = useQuery(userAuditQuery(user.id))
  if (history.isPending) {
    return <p className="text-sm text-muted-foreground" role="status"><Trans>Chargement de l’historique…</Trans></p>
  }
  if (history.isError) {
    return (
      <p className="rounded-xl border border-destructive/30 px-4 py-3 text-sm text-destructive" role="alert">
        <Trans>L’historique n’a pas pu être chargé. Réessayez dans un instant.</Trans>
      </p>
    )
  }
  if (history.data.items.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
        <Trans>Aucun événement enregistré pour ce compte.</Trans>
      </p>
    )
  }
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
      <ol className="relative flex flex-col gap-5 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-border">
        {history.data.items.map((entry) => (
          <HistoryItem key={entry.id} entry={entry} userId={user.id} />
        ))}
      </ol>
    </section>
  )
}

function HistoryItem({ entry, userId }: { entry: AdminAuditEntry; userId: string }) {
  const { i18n } = useLingui()
  const style = EVENTS[entry.action]
  const closedDomain = entry.details.closed_domain ?? entry.details.closedDomain
  // The applicant's own steps need no "by": only an admin's action is attributed.
  const byAdmin = entry.actorId !== null && entry.actorId !== userId && entry.actorEmail
  return (
    <li className="relative flex gap-3.5">
      <span
        className={cn(
          'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border bg-card [&_svg]:size-3.5',
          style?.tone === 'success' && 'border-success/40 text-success',
          style?.tone === 'danger' && 'border-destructive/40 text-destructive',
          (!style || style.tone === 'neutral' || style.tone === 'warning') && 'border-border text-muted-foreground',
        )}
        aria-hidden="true"
      >
        {style?.icon ?? <Clock3 />}
      </span>
      <div className="min-w-0 pt-1">
        <p className="text-sm font-medium">
          {style ? i18n._(style.label) : entry.action}
          {typeof closedDomain === 'string' && (
            <span className="font-normal text-muted-foreground"> · <Trans>domaine {closedDomain} fermé</Trans></span>
          )}
          {entry.details.with_reason === true || entry.details.withReason === true ? (
            <span className="font-normal text-muted-foreground"> · <Trans>avec motif</Trans></span>
          ) : null}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, i18n.locale)}</time>
          {byAdmin && <> · <Trans>par {entry.actorEmail}</Trans></>}
        </p>
      </div>
    </li>
  )
}
