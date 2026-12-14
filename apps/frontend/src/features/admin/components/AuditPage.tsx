import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import type { AdminAuditEntry } from '@/shared/api/contracts'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { auditAction, type AuditCategory, type AuditLevel } from '../audit-actions'
import { adminAuditQuery } from '../hooks'
import { downloadCsv, toCsv } from '../csv'
import { PageHeader, Seg, formatDateTime } from './AdminUi'
import { Icon } from './icons'

const PAGE_SIZE = 50
const LEVEL_TONE: Record<AuditLevel, string> = { info: 'gx-tag-grey', warn: 'gx-tag-orange', crit: 'gx-tag-red' }

/** Audit screen of the mock-up: every sensitive action, newest first; no question text is ever recorded. */
export function AuditPage() {
  const { t, i18n } = useLingui()
  const [offset, setOffset] = useState(0)
  const [category, setCategory] = useState<'all' | AuditCategory>('all')
  const [text, setText] = useState('')
  const audit = useQuery(adminAuditQuery(PAGE_SIZE, offset))
  const total = audit.data?.total ?? 0
  const needle = text.trim().toLowerCase()
  const actionLabel = (entry: AdminAuditEntry) => {
    const action = auditAction(entry.action)
    return action ? i18n._(action.label) : entry.action
  }
  const rows = (audit.data?.items ?? []).filter((entry) => {
    const action = auditAction(entry.action)
    if (category !== 'all' && (action?.category ?? 'system') !== category) return false
    return !needle || `${entry.actorEmail ?? ''} ${actionLabel(entry)} ${entry.targetType ?? ''}`.toLowerCase().includes(needle)
  })
  const levelLabel: Record<AuditLevel, string> = { info: t`Information`, warn: t`Attention`, crit: t`Critique` }

  function exportCsv() {
    const csv = toCsv(
      [t`Date`, t`Acteur`, t`Action`, t`Cible`, t`Niveau`],
      rows.map((entry) => [entry.createdAt, entry.actorEmail ?? t`Système`, actionLabel(entry), [entry.targetType, entry.targetId].filter(Boolean).join(' '), levelLabel[auditAction(entry.action)?.level ?? 'info']]),
    )
    downloadCsv(`genomica-journal-${new Date().toISOString().slice(0, 10)}.csv`, csv)
  }

  return (
    <>
      <PageHeader
        crumb={<Trans>Système / Journal d’audit</Trans>}
        title={<Trans>Journal d’audit</Trans>}
        sub={<Trans>Toutes les actions sensibles, horodatées et non modifiables. Aucun texte de question n’y figure.</Trans>}
        right={<button type="button" className="gx-btn" style={{ height: 38, fontSize: 13 }} disabled={rows.length === 0} onClick={exportCsv}><Trans>Exporter</Trans></button>}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
        <Seg
          label={t`Catégorie`}
          value={category}
          onChange={setCategory}
          options={[['all', t`Tout`], ['security', t`Sécurité`], ['accounts', t`Comptes`], ['system', t`Système`]]}
        />
        <label className="gx-search" style={{ flex: '1 1 260px', minWidth: 'min(260px, 100%)' }}>
          <Icon name="search" size={15} strokeWidth={2} />
          <span className="sr-only">{t`Rechercher dans le journal`}</span>
          <input type="search" className="gx-input" value={text} onChange={(event) => setText(event.target.value)} placeholder={t`Acteur, action ou cible`} style={{ height: 38 }} />
        </label>
      </div>
      <div style={{ background: 'var(--gx-surface)', border: '1px solid var(--gx-line)', borderRadius: 14, overflowX: 'auto', opacity: audit.isFetching && !audit.isPending ? 0.7 : 1 }}>
        <table className="gx-table" style={{ minWidth: 760 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '18%' }}><Trans>Date</Trans></th>
              <th scope="col" style={{ width: '22%' }}><Trans>Acteur</Trans></th>
              <th scope="col" style={{ width: '28%' }}><Trans>Action</Trans></th>
              <th scope="col" style={{ width: '18%' }}><Trans>Cible</Trans></th>
              <th scope="col" style={{ width: '14%' }}><Trans>Niveau</Trans></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => {
              const level = auditAction(entry.action)?.level ?? 'info'
              return (
                <tr key={entry.id}>
                  <td className="gx-num" style={{ color: 'var(--gx-muted)', whiteSpace: 'nowrap' }}>
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, i18n.locale)}</time>
                  </td>
                  <td style={{ overflowWrap: 'anywhere' }}>{entry.actorEmail ?? <Trans>Système</Trans>}</td>
                  <th scope="row" style={{ fontWeight: 500 }}>{actionLabel(entry)}</th>
                  <td style={{ color: 'var(--gx-text)' }}><AuditTarget entry={entry} /></td>
                  <td><span className={`gx-tag ${LEVEL_TONE[level]}`}>{levelLabel[level]}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {audit.isPending && <p role="status" className="gx-note" style={{ padding: 24, margin: 0, textAlign: 'center' }}><Trans>Chargement…</Trans></p>}
        {audit.isError && <p role="alert" style={{ padding: 24, margin: 0, textAlign: 'center', fontSize: 13, color: 'var(--gx-red-text)' }}><Trans>Le journal n’a pas pu être chargé.</Trans></p>}
        {audit.isSuccess && rows.length === 0 && (
          <div style={{ padding: 36, textAlign: 'center', fontSize: 13, color: 'var(--gx-muted)' }}><Trans>Aucun événement ne correspond à ces filtres.</Trans></div>
        )}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span className="gx-note">
          {total === 0 ? <Trans>Aucun événement</Trans> : <Trans>{offset + 1}–{Math.min(offset + PAGE_SIZE, total)} sur {total} événements · filtres appliqués à cette page</Trans>}
        </span>
        {total > PAGE_SIZE && (
          <span style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="gx-btn gx-btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><Trans>Précédent</Trans></button>
            <button type="button" className="gx-btn gx-btn-sm" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}><Trans>Suivant</Trans></button>
          </span>
        )}
      </div>
    </>
  )
}

/** A user opens their window; changed settings list their fields; anything else shows its type. */
function AuditTarget({ entry }: { entry: AdminAuditEntry }) {
  const fields = entry.details.fields
  if (entry.targetType === 'user' && entry.targetId && entry.action !== 'user.erase') {
    return <LocalizedLink to="/admin/users" search={{ user: entry.targetId }}><Trans>Fiche du compte</Trans></LocalizedLink>
  }
  if (Array.isArray(fields) && fields.every((field) => typeof field === 'string')) return <>{fields.join(', ')}</>
  return <>{entry.targetType ?? '—'}</>
}
