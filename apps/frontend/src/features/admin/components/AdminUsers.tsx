import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import type { AdminUser, AdminUserFilter } from '@/shared/api/contracts'
import { PROFESSION_SHORT_LABELS } from '@/features/auth/professions'
import { errorMessage } from '@/shared/api/errors'
import { adminUsersQuery } from '../hooks'
import { downloadCsv, toCsv } from '../csv'
import { Avatar, PageHeader, StatusTag, formatDate, formatRelative } from './AdminUi'
import { Icon } from './icons'
import { AdminUserDialog } from './AdminUserDetails'

const PAGE_SIZE = 25
// Largest page the API serves: the export walks through the list in such steps.
const EXPORT_PAGE_SIZE = 100
// Waits for a pause in typing before asking the server.
const SEARCH_DELAY_MS = 300

type Tab = '' | AdminUserFilter

/** Users screen of the mock-up: status tabs with their counts, a search, the table, a window per user. */
export function AdminUsers() {
  const { t, i18n } = useLingui()
  const navigate = useNavigate({ from: '/$lang/admin/users' })
  const search = useSearch({ from: '/$lang/admin/users/' })
  const queryClient = useQueryClient()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<Tab>(search.status ?? '')
  const [offset, setOffset] = useState(0)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(text.trim())
      setOffset(0)
    }, SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [text])

  const tabs: Array<[Tab, ReactNode]> = [
    ['', <Trans key="all">Tous</Trans>],
    ['active', <Trans key="active">Actifs</Trans>],
    ['inactive', <Trans key="inactive">Inactifs</Trans>],
    ['pending', <Trans key="pending">En attente</Trans>],
    ['suspended', <Trans key="suspended">Suspendus</Trans>],
  ]
  // A filter reached from another page (online, offline, refused) gets its own tab while it is selected.
  const extra: Partial<Record<Tab, ReactNode>> = {
    online: <Trans>En ligne</Trans>,
    offline: <Trans>Hors ligne</Trans>,
    rejected: <Trans>Refusés</Trans>,
  }
  if (extra[tab]) tabs.push([tab, extra[tab]])

  const counts = useQueries({
    queries: tabs.map(([id]) => adminUsersQuery({ query, status: id || undefined, limit: 1, offset: 0 })),
  })
  const list = useQuery(adminUsersQuery({ query, status: tab || undefined, limit: PAGE_SIZE, offset }))
  const rows = list.data?.items ?? []
  const total = list.data?.total ?? 0
  // The open window lives in the URL (?user=…): other pages link to it, and Back closes it.
  const openUser = (userId: string | undefined) => navigate({ search: (previous) => ({ ...previous, user: userId }), resetScroll: false })

  async function exportCsv() {
    setExporting(true)
    try {
      const all: AdminUser[] = []
      for (let start = 0; ; start += EXPORT_PAGE_SIZE) {
        const page = await queryClient.fetchQuery(adminUsersQuery({ query, status: tab || undefined, limit: EXPORT_PAGE_SIZE, offset: start }))
        all.push(...page.items)
        if (page.items.length === 0 || all.length >= page.total) break
      }
      const csv = toCsv(
        [t`Nom`, t`E-mail`, t`Fonction`, t`Établissement`, t`Statut`, t`Questions (30 j)`, t`Dernière activité`, t`Inscription`],
        all.map((user) => [
          user.fullName, user.email, user.profession && i18n._(PROFESSION_SHORT_LABELS[user.profession]), user.organization,
          user.status, user.recentQuestionCount, user.lastActivityAt, user.createdAt,
        ]),
      )
      downloadCsv(`genomica-utilisateurs-${new Date().toISOString().slice(0, 10)}.csv`, csv)
    } catch {
      toast.error(i18n._(errorMessage(null)))
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <PageHeader
        crumb={<Trans>Comptes / Utilisateurs</Trans>}
        title={<Trans>Utilisateurs</Trans>}
        sub={<Trans>Professionnels de santé ayant un compte. L’administrateur est un compte système : il n’apparaît pas ici.</Trans>}
        right={
          <button type="button" className="gx-btn" style={{ height: 38, fontSize: 13 }} disabled={exporting || total === 0} onClick={exportCsv}>
            {exporting ? <Trans>Export…</Trans> : <Trans>Exporter en CSV</Trans>}
          </button>
        }
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div role="tablist" aria-label={t`Statut`} className="gx-pills">
          {tabs.map(([id, label], index) => (
            <button
              key={id || 'all'}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="gx-pill"
              style={{ height: 34, borderRadius: 9, padding: '0 12px', fontSize: 13, gap: 8 }}
              onClick={() => { setTab(id); setOffset(0) }}
            >
              {label}
              <span
                className="gx-num"
                style={{ fontSize: 11.5, borderRadius: 999, padding: '0 7px', ...(tab === id ? { background: 'var(--gx-teal)', color: 'var(--gx-on-teal)' } : { background: 'var(--gx-line-row)', color: 'var(--gx-muted)' }) }}
              >
                {counts[index]?.data?.total ?? '…'}
              </span>
            </button>
          ))}
        </div>
        <label className="gx-search" style={{ flex: '1 1 260px', minWidth: 'min(260px, 100%)' }}>
          <Icon name="search" size={15} strokeWidth={2} />
          <span className="sr-only">{t`Rechercher un utilisateur`}</span>
          <input type="search" className="gx-input" value={text} onChange={(event) => setText(event.target.value)} placeholder={t`Nom, e-mail ou établissement`} style={{ height: 38 }} />
        </label>
      </div>
      <div style={{ background: 'var(--gx-surface)', border: '1px solid var(--gx-line)', borderRadius: 14, overflowX: 'auto', opacity: list.isFetching && !list.isPending ? 0.7 : 1 }}>
        <table className="gx-table" style={{ minWidth: 720 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '36%' }}><Trans>Utilisateur</Trans></th>
              <th scope="col" style={{ width: '24%' }}><Trans>Établissement</Trans></th>
              <th scope="col" style={{ width: '13%' }}><Trans>Statut</Trans></th>
              <th scope="col" style={{ width: '13%' }}><Trans>Questions (30 j)</Trans></th>
              <th scope="col" style={{ width: '14%' }}><Trans>Dernière activité</Trans></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((user) => {
              const name = user.fullName || user.email
              return (
                <tr key={user.id}>
                  <th scope="row">
                    <button
                      type="button"
                      onClick={() => openUser(user.id)}
                      aria-label={t`Voir le profil de ${name}`}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, border: 0, background: 'transparent', padding: 0, textAlign: 'left' }}
                    >
                      <Avatar name={name} online={user.accountStatus === 'active' ? user.online : undefined} />
                      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--gx-ink)', overflowWrap: 'anywhere' }}>{name}</span>
                        <span style={{ fontSize: 12, color: 'var(--gx-muted)' }}>
                          {user.profession ? i18n._(PROFESSION_SHORT_LABELS[user.profession]) : user.email}
                        </span>
                      </span>
                    </button>
                  </th>
                  <td style={{ color: 'var(--gx-text)' }}>{user.organization ?? '—'}</td>
                  <td><StatusTag status={user.status} accountStatus={user.accountStatus} /></td>
                  <td className="gx-num">{user.recentQuestionCount}</td>
                  <td style={{ color: 'var(--gx-muted)' }}>
                    {user.online ? (
                      <span style={{ color: 'var(--gx-green-text)', fontWeight: 500 }}><Trans>En ligne</Trans></span>
                    ) : user.lastActivityAt ? (
                      <time dateTime={user.lastActivityAt} title={formatDate(user.lastActivityAt, i18n.locale)}>{formatRelative(user.lastActivityAt, i18n.locale)}</time>
                    ) : (
                      <Trans>jamais</Trans>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {list.isPending && <p role="status" className="gx-note" style={{ padding: 24, textAlign: 'center', margin: 0 }}><Trans>Chargement…</Trans></p>}
        {list.isError && <p role="alert" style={{ padding: 24, textAlign: 'center', margin: 0, fontSize: 13, color: 'var(--gx-red-text)' }}><Trans>La liste n’a pas pu être chargée.</Trans></p>}
        {list.isSuccess && rows.length === 0 && (
          <div style={{ padding: '40px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}><Trans>Aucun utilisateur ne correspond</Trans></span>
            <span style={{ fontSize: 13, color: 'var(--gx-muted)' }}><Trans>Modifiez la recherche ou choisissez un autre statut.</Trans></span>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span className="gx-note">
          <Trans>{total} utilisateurs · cliquez sur un nom pour ouvrir son profil</Trans>
        </span>
        {total > PAGE_SIZE && (
          <span style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="gx-btn gx-btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><Trans>Précédent</Trans></button>
            <button type="button" className="gx-btn gx-btn-sm" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}><Trans>Suivant</Trans></button>
          </span>
        )}
      </div>
      {search.user && <AdminUserDialog userId={search.user} onClose={() => openUser(undefined)} />}
    </>
  )
}
