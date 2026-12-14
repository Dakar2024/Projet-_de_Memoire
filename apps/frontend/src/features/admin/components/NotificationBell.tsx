import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { sessionQuery } from '@/features/auth/hooks'
import { LocalizedLink } from '@/shared/components/LocalizedLink'
import { accessRequestsQuery, adminAuditQuery } from '../hooks'
import { auditAction } from '../audit-actions'
import { NOTIFICATIONS_SEEN_KEY, buildNotifications, type AdminNotification } from '../notifications'
import { formatRelative } from './AdminUi'
import { ICON_PATHS } from './icons'

type Tab = 'all' | 'unread'

const LOOK = {
  request: { bg: 'var(--gx-orange-soft)', fg: 'var(--gx-orange-text)', path: ICON_PATHS.userPlus },
  security: { bg: 'var(--gx-red-soft)', fg: 'var(--gx-red-text)', path: ICON_PATHS.alert },
  accounts: { bg: 'var(--gx-green-soft)', fg: 'var(--gx-green-text)', path: ICON_PATHS.users },
  system: { bg: 'var(--gx-blue-soft)', fg: 'var(--gx-blue-text)', path: ICON_PATHS.check },
} as const

/** Bell and panel of the mock-up: waiting requests and what others did; the read mark stays in this browser. */
export function NotificationBell() {
  const { t } = useLingui()
  const admin = useQuery(sessionQuery).data
  const requests = useQuery(accessRequestsQuery).data ?? []
  const audit = useQuery(adminAuditQuery(50, 0)).data?.items ?? []
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('all')
  const [seenAt, setSeenAt] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)

  // localStorage exists only in the browser: read after the server render.
  useEffect(() => setSeenAt(window.localStorage.getItem(NOTIFICATIONS_SEEN_KEY)), [])

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const items = buildNotifications(requests, audit, admin?.id ?? '', seenAt)
  const unread = items.filter((item) => item.unread).length
  const shown = tab === 'unread' ? items.filter((item) => item.unread) : items

  function markAllRead() {
    const now = new Date().toISOString()
    window.localStorage.setItem(NOTIFICATIONS_SEEN_KEY, now)
    setSeenAt(now)
  }

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button
        type="button"
        className="gx-bell"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread ? t`Notifications, ${unread} non lues` : t`Notifications`}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d={ICON_PATHS.bell} /></svg>
        {unread > 0 && <span className="gx-bell-count" aria-hidden="true">{unread}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label={t`Notifications`} className="gx-notif-panel">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '14px 16px', borderBottom: '1px solid var(--gx-line-soft)' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}><Trans>Notifications</Trans></span>
            <span style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                onClick={markAllRead}
                disabled={unread === 0}
                style={{ height: 30, padding: '0 8px', border: 0, borderRadius: 8, background: 'transparent', fontSize: 12.5, fontWeight: 500, color: unread ? 'var(--gx-teal)' : 'var(--gx-grey-dot)' }}
              >
                <Trans>Tout marquer comme lu</Trans>
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t`Fermer les notifications`}
                style={{ width: 30, height: 30, border: 0, borderRadius: 8, background: 'transparent', color: 'var(--gx-muted)', fontSize: 18, lineHeight: 1 }}
              >
                ×
              </button>
            </span>
          </div>
          <div role="tablist" aria-label={t`Filtre des notifications`} style={{ display: 'flex', gap: 6, padding: '10px 16px 4px' }}>
            {([['all', <Trans key="all">Toutes</Trans>], ['unread', <Trans key="unread">Non lues ({unread})</Trans>]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className="gx-pill" style={{ height: 28, padding: '0 10px' }} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 360, overflowY: 'auto', padding: '4px 8px 8px' }}>
            {shown.map((item) => <NotificationItem key={item.id} item={item} onOpen={() => setOpen(false)} />)}
            {shown.length === 0 && (
              <div style={{ padding: '28px 12px', textAlign: 'center', fontSize: 13, color: 'var(--gx-muted)' }}>
                {tab === 'unread' ? <Trans>Aucune notification non lue.</Trans> : <Trans>Aucune notification.</Trans>}
              </div>
            )}
          </div>
          <LocalizedLink
            to="/admin/audit"
            onClick={() => setOpen(false)}
            style={{ borderTop: '1px solid var(--gx-line-soft)', padding: '12px 16px', fontSize: 13, fontWeight: 500, textDecoration: 'none' }}
          >
            <Trans>Voir tout le journal d’audit</Trans>
          </LocalizedLink>
        </div>
      )}
    </div>
  )
}

function NotificationItem({ item, onOpen }: { item: AdminNotification; onOpen: () => void }) {
  const { i18n } = useLingui()
  const action = item.kind === 'audit' ? auditAction(item.action) : undefined
  const look = item.kind === 'request' ? LOOK.request : LOOK[action?.category ?? 'system']
  return (
    <LocalizedLink
      to={item.kind === 'request' ? '/admin/requests' : '/admin/audit'}
      onClick={onOpen}
      style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 8px', borderRadius: 10, textDecoration: 'none', color: 'var(--gx-ink)', background: item.unread ? 'var(--gx-unread)' : undefined }}
    >
      <span style={{ width: 32, height: 32, borderRadius: 9, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: look.bg, color: look.fg }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={look.path} /></svg>
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 13.5, fontWeight: item.unread ? 650 : 500 }}>
          {item.kind === 'request' ? <Trans>Nouvelle demande d’accès</Trans> : action ? i18n._(action.label) : item.action}
          {item.unread && <span className="sr-only"> (<Trans>non lue</Trans>)</span>}
        </span>
        <span style={{ fontSize: 12.5, color: 'var(--gx-muted)', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
          {item.kind === 'request'
            ? <Trans>{item.name || item.email} attend une validation.</Trans>
            : item.actorEmail ?? <Trans>Système</Trans>}
        </span>
        <time dateTime={item.createdAt} style={{ fontSize: 11.5, color: 'var(--gx-faint)' }}>{formatRelative(item.createdAt, i18n.locale)}</time>
      </span>
    </LocalizedLink>
  )
}
