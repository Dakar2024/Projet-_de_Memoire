import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearch } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { msg } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import type { MessageDescriptor } from '@lingui/core'
import { Search, ChevronLeft, ChevronRight, UserRound } from 'lucide-react'
import type { AdminUserStatus } from '@/shared/api/contracts'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { Button } from '@/shared/components/ui/button'
import { AdminPageHeading, AdminStatusBadge, formatDate, formatDateTime } from './AdminUi'
import { adminUsersQuery } from '../hooks'

const PAGE_SIZE = 25
const STATUS_FILTERS: Array<{ value: '' | AdminUserStatus; label: MessageDescriptor }> = [
  { value: '', label: msg`Tous les statuts` },
  { value: 'active', label: msg`Actif` },
  { value: 'inactive', label: msg`Inactif` },
  { value: 'pending', label: msg`En attente` },
  { value: 'rejected', label: msg`Refusé` },
  { value: 'suspended', label: msg`Suspendu` },
]

export function AdminUsers() {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/admin/users/' })
  const search = useSearch({ from: '/$lang/admin/users/' })
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'' | AdminUserStatus>(search.status ?? '')
  const [offset, setOffset] = useState(0)
  const filters = { query, status: status || undefined, limit: PAGE_SIZE, offset }
  const { data } = useSuspenseQuery(adminUsersQuery(filters))
  const page = Math.floor(offset / PAGE_SIZE) + 1
  const pageCount = Math.max(1, Math.ceil(data.total / PAGE_SIZE))

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setQuery(searchText.trim())
    setOffset(0)
  }

  return (
    <div className="flex flex-col gap-7">
      <AdminPageHeading
        title={<Trans>Gestion des utilisateurs</Trans>}
        description={<Trans>Recherchez les comptes, consultez leur activité et gérez leur accès.</Trans>}
      />
      <div className="flex flex-col gap-3 rounded-[22px] border border-border/80 bg-card p-4 shadow-sm sm:flex-row sm:p-5">
        <form onSubmit={submitSearch} className="flex min-w-0 flex-1 gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">{t`Rechercher par nom ou e-mail`}</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden="true" />
            <input
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder={t`Nom ou adresse e-mail`}
              className="min-h-11 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
            />
          </label>
          <Button type="submit"><Trans>Rechercher</Trans></Button>
        </form>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="sr-only">{t`Filtrer par statut`}</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as '' | AdminUserStatus)
              setOffset(0)
            }}
            className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10 sm:w-auto"
          >
            {STATUS_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>{i18n._(option.label)}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-hidden rounded-[22px] border border-border/80 bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border/80 px-4 py-4 text-sm sm:px-5">
          <p className="font-semibold">{i18n.number(data.total)} <Trans>comptes</Trans></p>
          <p className="text-muted-foreground"><Trans>Page {page} sur {pageCount}</Trans></p>
        </div>
        {data.items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-5 py-14 text-center text-muted-foreground">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-faint">
              <UserRound className="size-5" aria-hidden="true" />
            </span>
            <p className="font-medium"><Trans>Aucun utilisateur trouvé.</Trans></p>
            <p className="text-sm"><Trans>Modifiez les critères de recherche ou le filtre.</Trans></p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="bg-muted/40 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium"><Trans>Utilisateur</Trans></th>
                  <th scope="col" className="px-4 py-3 font-medium"><Trans>Statut</Trans></th>
                  <th scope="col" className="px-4 py-3 font-medium"><Trans>Fonction</Trans></th>
                  <th scope="col" className="px-4 py-3 font-medium"><Trans>Inscription</Trans></th>
                  <th scope="col" className="px-4 py-3 font-medium"><Trans>Dernière connexion</Trans></th>
                  <th scope="col" className="px-4 py-3 text-right font-medium"><Trans>Sessions</Trans></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((user) => (
                  <tr key={user.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border text-xs font-semibold text-primary">
                          {getInitials(user.fullName || user.email)}
                        </span>
                        <div className="min-w-0">
                          <Link
                            to="/$lang/admin/users/$userId"
                            params={{ lang, userId: user.id }}
                            className="block truncate rounded font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                          >
                            {user.fullName || user.email}
                          </Link>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{user.email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5"><AdminStatusBadge status={user.status} accountStatus={user.accountStatus} /></td>
                    <td className="px-4 py-3.5 text-muted-foreground">
                      {user.profession ? i18n._(PROFESSION_LABELS[user.profession]) : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-muted-foreground">{formatDate(user.createdAt, i18n.locale)}</td>
                    <td className="px-4 py-3.5 text-muted-foreground">{formatDateTime(user.lastLoginAt, i18n.locale)}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums">{i18n.number(user.loginCount)}</td>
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={offset === 0}
              aria-label={t`Page précédente`}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              <ChevronLeft aria-hidden="true" />
              <span className="hidden sm:inline"><Trans>Précédent</Trans></span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={offset + PAGE_SIZE >= data.total}
              aria-label={t`Page suivante`}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              <span className="hidden sm:inline"><Trans>Suivant</Trans></span>
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function getInitials(name: string): string {
  const parts = name.trim().split(/[\s@.]+/).filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}
