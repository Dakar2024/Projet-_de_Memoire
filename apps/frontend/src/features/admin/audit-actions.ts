import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'

export type AuditCategory = 'accounts' | 'security' | 'system'
export type AuditLevel = 'info' | 'warn' | 'crit'

type AuditAction = { label: MessageDescriptor; category: AuditCategory; level: AuditLevel }

/** Every action the backend writes (apps/backend/features/audit), as a reader says it. */
export const AUDIT_ACTIONS: Record<string, AuditAction> = {
  'user.register': { label: msg`Demande d’accès envoyée`, category: 'accounts', level: 'info' },
  'user.verify_email': { label: msg`Adresse e-mail confirmée`, category: 'accounts', level: 'info' },
  'user.approve': { label: msg`Compte validé`, category: 'accounts', level: 'info' },
  // Former open_domains rule (removed 2026-12-13): kept so older journal entries still read well.
  'user.auto_approve': { label: msg`Compte validé automatiquement`, category: 'accounts', level: 'info' },
  'user.activate': { label: msg`Compte activé par l’utilisateur`, category: 'accounts', level: 'info' },
  'user.reject': { label: msg`Demande refusée`, category: 'accounts', level: 'info' },
  'user.suspend': { label: msg`Compte suspendu`, category: 'accounts', level: 'warn' },
  'user.reactivate': { label: msg`Compte réactivé`, category: 'accounts', level: 'info' },
  'user.update': { label: msg`Quota du compte modifié`, category: 'accounts', level: 'info' },
  'user.erase': { label: msg`Compte supprimé`, category: 'accounts', level: 'warn' },
  'user.reset_password': { label: msg`Mot de passe réinitialisé`, category: 'security', level: 'info' },
  'admin.mfa_enable': { label: msg`Double authentification activée`, category: 'security', level: 'info' },
  'admin.recovery_code_used': { label: msg`Code de secours utilisé`, category: 'security', level: 'crit' },
  'settings.update': { label: msg`Paramètres modifiés`, category: 'system', level: 'info' },
}

/** Unknown actions (a newer backend) still show, with their raw code, as plain information. */
export function auditAction(action: string): AuditAction | undefined {
  return AUDIT_ACTIONS[action]
}
