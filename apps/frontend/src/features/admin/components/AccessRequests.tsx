import { Trans, useLingui } from '@lingui/react/macro'
import { msg } from '@lingui/core/macro'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { Building2, Check, CircleAlert, Clock3, History, Inbox, MailWarning, Search, Users, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { AccessRequest, AdminAuditEntry, AdminUser } from '@/shared/api/contracts'
import { Button } from '@/shared/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { inputClass } from '@/features/auth/components/FormBits'
import { isPersonalDomain } from '@/features/auth/email'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { cn } from '@/lib/utils'
import { accessRequestsQuery, adminAuditQuery, domainAccountsQuery, pendingAccountsQuery } from '../hooks'
import { useAccessDecision } from './useAccessDecision'
import { AdminPageHeading, AdminStatusBadge, PersonalEmailBadge, formatDateTime, formatRelative } from './AdminUi'

type View = 'pending' | 'activation' | 'processed'

/** Ready-made reasons: most refusals say the same thing, the admin can still edit the text. */
const REJECTION_REASONS = [
  msg`Usage hors du périmètre de la plateforme.`,
  msg`Adresse e-mail non reconnue par notre équipe.`,
  msg`Merci d’utiliser l’adresse de votre établissement.`,
]

const domainOf = (email: string) => email.slice(email.lastIndexOf('@') + 1).toLowerCase()

/**
 * Validation page: the queue on the left, the selected request on the right (list/detail).
 * The admin decides without leaving the list; once decided, the next request opens.
 */
export function AccessRequests() {
  const { data: requests } = useSuspenseQuery(accessRequestsQuery)
  const { data: audit } = useSuspenseQuery(adminAuditQuery(100, 0))
  const { data: waiting } = useSuspenseQuery(pendingAccountsQuery)
  const [view, setView] = useState<View>('pending')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { t } = useLingui()

  const needle = search.trim().toLowerCase()
  const matches = (email: string, name = '') => !needle || `${email} ${name}`.toLowerCase().includes(needle)
  const pending = requests.filter((request) => matches(request.email, request.fullName))
  // Approved, but the user has not clicked the activation link yet: shown read-only, nothing to decide.
  const activation = waiting.items.filter((user) => user.accountStatus === 'pending_activation')
  const decisions = audit.items.filter((entry) => entry.action === 'user.approve' || entry.action === 'user.reject')
  // A decided request leaves the list: falling back to the first one opens the next request.
  const selected = pending.find((request) => request.id === selectedId) ?? pending[0]

  const tabs: { id: View; label: ReactNode; count: number }[] = [
    { id: 'pending', label: <Trans>En attente</Trans>, count: requests.length },
    { id: 'activation', label: <Trans>Activation en attente</Trans>, count: activation.length },
    { id: 'processed', label: <Trans>Traitées</Trans>, count: decisions.length },
  ]

  return (
    <section className="flex flex-col gap-7">
      <AdminPageHeading
        title={<Trans>Demandes d’accès</Trans>}
        description={
          <Trans>
            Demandes envoyées depuis le formulaire d’inscription. Validez ou refusez : le demandeur est prévenu par
            e-mail.
          </Trans>
        }
        action={
          <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-warning/30 px-4 text-sm font-semibold text-warning">
            <Clock3 className="size-4" aria-hidden="true" />
            {requests.length} <Trans>en attente</Trans>
          </span>
        }
      />
      <Tabs value={view} onValueChange={(value) => setView(value as View)} className="gap-6">
      <div className="flex flex-col gap-3 border-b border-border sm:flex-row sm:items-end sm:justify-between">
        <TabsList variant="line" aria-label={t`Demandes d’accès`} className="h-auto gap-4 pb-1">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id} className="flex-none px-1 pb-2 font-semibold">
              {tab.label} · {tab.count}
            </TabsTrigger>
          ))}
        </TabsList>
        {view !== 'processed' && (
          <label className="relative mb-2 block sm:w-72">
            <span className="sr-only">{t`Rechercher une adresse`}</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t`Rechercher une adresse`}
              className={cn(inputClass, 'h-10 pl-9')}
            />
          </label>
        )}
      </div>

      <TabsContent value="pending">
        {pending.length === 0 ? (
          <EmptyState searching={needle !== ''} />
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
            <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card" aria-label={t`Demandes en attente`}>
              {pending.map((request) => (
                <RequestRow
                  key={request.id}
                  request={request}
                  selected={request.id === selected?.id}
                  onSelect={() => setSelectedId(request.id)}
                />
              ))}
            </ul>
            {selected && <DecisionPanel key={selected.id} request={selected} />}
          </div>
        )}
      </TabsContent>
      <TabsContent value="activation">
        <ActivationList users={activation.filter((user) => matches(user.email, user.fullName))} />
      </TabsContent>
      <TabsContent value="processed">
        <ProcessedList decisions={decisions} />
      </TabsContent>
      </Tabs>
    </section>
  )
}

function EmptyState({ searching }: { searching: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-border bg-card/70 px-6 py-16 text-center text-muted-foreground">
      <span className="flex size-12 items-center justify-center rounded-2xl border border-success/30 text-success">
        <Inbox className="size-5" aria-hidden="true" />
      </span>
      <p className="font-medium">
        {searching ? <Trans>Aucune demande ne correspond à cette recherche.</Trans> : <Trans>Aucune demande en attente.</Trans>}
      </p>
    </div>
  )
}

function RequestRow({ request, selected, onSelect }: { request: AccessRequest; selected: boolean; onSelect: () => void }) {
  const { i18n } = useLingui()
  const personal = isPersonalDomain(domainOf(request.email))
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex w-full items-start gap-3 border-l-2 px-4 py-3.5 text-left transition-colors',
          selected ? 'border-l-primary bg-primary/6' : 'border-l-transparent hover:bg-muted/60',
        )}
      >
        <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', selected ? 'bg-primary' : 'bg-warning')} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{request.fullName || request.email}</span>
          {request.fullName && <span className="block truncate text-xs text-muted-foreground">{request.email}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {personal ? (
              <PersonalEmailBadge />
            ) : (
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3" aria-hidden="true" />
                {domainOf(request.email)}
              </span>
            )}
          </span>
        </span>
        <time dateTime={request.createdAt} className="shrink-0 text-xs text-muted-foreground" title={formatDateTime(request.createdAt, i18n.locale)}>
          {formatRelative(request.createdAt, i18n.locale)}
        </time>
      </button>
    </li>
  )
}

/** Everything the admin needs to decide, and the two actions; the request carries only an e-mail, so context helps. */
function DecisionPanel({ request }: { request: AccessRequest }) {
  const { t, i18n } = useLingui()
  const decision = useAccessDecision({ confirm: false })
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const domain = domainOf(request.email)
  const personal = isPersonalDomain(domain)
  const provided = [
    { label: <Trans>Nom</Trans>, value: request.fullName },
    { label: <Trans>Fonction</Trans>, value: request.profession && i18n._(PROFESSION_LABELS[request.profession]) },
    { label: <Trans>Établissement</Trans>, value: request.organization },
    { label: <Trans>Usage prévu</Trans>, value: request.intendedUse },
  ].filter((item) => item.value)

  return (
    <aside
      aria-label={t`Demande de ${request.email}`}
      className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 shadow-sm lg:sticky lg:top-6 sm:p-6"
    >
      <header className="flex flex-col gap-1">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground"><Trans>Demande d’accès</Trans></p>
        <h2 className="break-all text-lg font-semibold tracking-tight">{request.email}</h2>
        <p className="text-sm text-muted-foreground">
          <Trans>
            Envoyée le {formatDateTime(request.createdAt, i18n.locale)} ({formatRelative(request.createdAt, i18n.locale)})
          </Trans>
        </p>
      </header>

      <section className="flex flex-col gap-2.5">
        <h3 className="text-sm font-semibold"><Trans>À savoir avant de décider</Trans></h3>
        <ul className="flex flex-col gap-2 text-sm">
          {personal ? (
            <Signal tone="warning" icon={<MailWarning className="size-4" aria-hidden="true" />}>
              <Trans>
                Adresse personnelle ({domain}) : acceptée parce que ce domaine figure dans vos domaines autorisés.
              </Trans>
            </Signal>
          ) : (
            <Signal tone="success" icon={<Building2 className="size-4" aria-hidden="true" />}>
              <Trans>Domaine d’établissement : {domain}</Trans>
            </Signal>
          )}
          {!personal && <ColleaguesSignal domain={domain} />}
        </ul>
      </section>

      {provided.length > 0 && (
        <dl className="grid gap-3 rounded-xl border border-border/70 p-4 text-sm">
          {provided.map((item, index) => (
            <div key={index}>
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="mt-0.5 whitespace-pre-line font-medium">{item.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {rejecting ? (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <p className="text-sm font-medium"><Trans>Motif du refus (facultatif)</Trans></p>
          <div className="flex flex-wrap gap-2">
            {REJECTION_REASONS.map((preset) => {
              const text = i18n._(preset)
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={reason === text}
                  onClick={() => setReason(text)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs transition-colors',
                    reason === text ? 'border-primary bg-primary/8 text-primary' : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  {text}
                </button>
              )
            })}
          </div>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="sr-only">{t`Motif du refus`}</span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder={t`Écrire un motif…`}
              className={cn(inputClass, 'h-auto min-h-[84px] py-3 font-normal')}
            />
          </label>
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {reason.trim() ? (
              <Trans>Le demandeur recevra un e-mail de refus contenant ce motif.</Trans>
            ) : (
              <Trans>Le demandeur recevra un e-mail de refus, sans motif.</Trans>
            )}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="destructive" disabled={decision.isPending} onClick={() => decision.submit(request, 'reject', reason.trim())}>
              <X aria-hidden="true" />
              <Trans>Confirmer le refus</Trans>
            </Button>
            <Button variant="outline" disabled={decision.isPending} onClick={() => setRejecting(false)}>
              <Trans>Annuler</Trans>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 border-t border-border pt-4">
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="outline" size="lg" disabled={decision.isPending} onClick={() => setRejecting(true)}>
              <Trans>Refuser…</Trans>
            </Button>
            <Button size="lg" disabled={decision.isPending} onClick={() => decision.submit(request, 'approve')}>
              <Check aria-hidden="true" />
              <Trans>Valider</Trans>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            <Trans>Valider envoie au demandeur un e-mail avec le lien d’activation de son compte.</Trans>
          </p>
        </div>
      )}
    </aside>
  )
}

function Signal({ tone, icon, children }: { tone: 'success' | 'warning' | 'neutral'; icon: ReactNode; children: ReactNode }) {
  return (
    <li
      className={cn(
        'flex items-start gap-2.5 rounded-xl border px-3 py-2.5',
        tone === 'success' && 'border-success/25 text-foreground [&_svg]:text-success',
        tone === 'warning' && 'border-warning/30 text-foreground [&_svg]:text-warning',
        tone === 'neutral' && 'border-border text-muted-foreground',
      )}
    >
      <span className="mt-px shrink-0">{icon}</span>
      <span>{children}</span>
    </li>
  )
}

function ColleaguesSignal({ domain }: { domain: string }) {
  const accounts = useQuery(domainAccountsQuery(domain))
  const icon = <Users className="size-4" aria-hidden="true" />
  if (accounts.isPending) return <Signal tone="neutral" icon={icon}><Trans>Recherche des collègues…</Trans></Signal>
  if (accounts.isError) return null
  const active = accounts.data.active
  return active > 0 ? (
    <Signal tone="success" icon={icon}>
      <Trans>
        {active} compte(s) déjà actif(s) avec une adresse @{domain}
      </Trans>
    </Signal>
  ) : (
    <Signal tone="neutral" icon={icon}>
      <Trans>Premier compte pour @{domain} : aucun collègue n’utilise encore la plateforme.</Trans>
    </Signal>
  )
}

/** Approved accounts whose owner has not clicked the activation link yet: nothing to decide, only to follow. */
function ActivationList({ users }: { users: AdminUser[] }) {
  const { i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/requests' })
  if (users.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
        <Trans>Aucun compte en attente d’activation.</Trans>
      </p>
    )
  }
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        <Trans>
          Comptes validés dont le titulaire n’a pas encore cliqué sur le lien d’activation reçu par e-mail. Le compte
          s’ouvre dès ce clic.
        </Trans>
      </p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {users.map((user) => (
          <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <Link
                to="/$lang/admin/users/$userId"
                params={{ lang, userId: user.id }}
                className="block truncate text-sm font-medium hover:text-primary hover:underline"
              >
                {user.fullName || user.email}
              </Link>
              <p className="mt-0.5 text-xs text-muted-foreground">
                <Trans>Demande envoyée {formatRelative(user.createdAt, i18n.locale)}</Trans>
              </p>
            </div>
            <AdminStatusBadge status={user.status} accountStatus={user.accountStatus} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function ProcessedList({ decisions }: { decisions: AdminAuditEntry[] }) {
  const { i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/requests' })
  const approved = decisions.filter((entry) => entry.action === 'user.approve').length
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <History className="size-4 text-muted-foreground" aria-hidden="true" />
          <Trans>Historique des décisions</Trans>
        </h2>
        <p className="text-sm text-muted-foreground">
          <Trans>{approved} validée(s) · {decisions.length - approved} refusée(s)</Trans>
        </p>
      </div>
      {decisions.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
          <Trans>Aucune décision enregistrée pour le moment.</Trans>
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {decisions.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-full',
                    entry.action === 'user.approve' ? 'bg-success/12 text-success' : 'bg-destructive/10 text-destructive',
                  )}
                  aria-hidden="true"
                >
                  {entry.action === 'user.approve' ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {entry.action === 'user.approve' ? <Trans>Demande validée</Trans> : <Trans>Demande refusée</Trans>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, i18n.locale)}</time>
                    {entry.actorEmail && <> · <Trans>par {entry.actorEmail}</Trans></>}
                  </p>
                </div>
              </div>
              {entry.targetId && (
                <Link
                  to="/$lang/admin/users/$userId"
                  params={{ lang, userId: entry.targetId }}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <Trans>Voir la fiche</Trans>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
