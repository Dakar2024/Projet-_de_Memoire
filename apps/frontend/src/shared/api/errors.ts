import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import type { ApiErrorCode } from './contracts'

/** Error raised for any non-2xx backend answer; `code` drives the message shown to the user. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly status: number,
    readonly retryAfterS?: number,
  ) {
    super(code)
    this.name = 'ApiError'
  }
}

const MESSAGES: Record<ApiErrorCode, MessageDescriptor> = {
  unauthorized: msg`Votre session a expiré. Reconnectez-vous.`,
  forbidden: msg`Vous n'avez pas accès à cette action.`,
  invalid_credentials: msg`E-mail ou mot de passe incorrect.`,
  invalid_password: msg`Mot de passe actuel incorrect.`,
  admin_sign_in_required: msg`Les administrateurs se connectent depuis la page d'administration.`,
  invalid_mfa_code: msg`Code invalide ou déjà utilisé. Attendez le code suivant et réessayez.`,
  mfa_already_enabled: msg`La double authentification est déjà activée pour ce compte.`,
  mfa_not_enabled: msg`Activez d'abord la double authentification.`,
  account_pending_review: msg`Votre demande d'accès est en cours d'examen.`,
  account_pending_activation: msg`Votre compte est validé : activez-le avec le lien reçu par e-mail.`,
  account_rejected: msg`Votre demande d'accès n'a pas été acceptée.`,
  account_suspended: msg`Ce compte est suspendu. Contactez un administrateur.`,
  invalid_image: msg`Image refusée : choisissez une photo JPEG, PNG ou WebP de 2 Mo maximum.`,
  domain_still_allowed: msg`Retirez d'abord ce domaine de la liste des domaines autorisés.`,
  email_not_professional: msg`Utilisez l'adresse de votre établissement ou laboratoire, pas une messagerie personnelle.`,
  registration_closed: msg`Les inscriptions sont fermées pour le moment.`,
  invalid_token: msg`Ce lien n'est plus valable : il a expiré ou a déjà servi.`,
  invalid_transition: msg`Cette demande a déjà été traitée.`,
  last_admin: msg`Impossible : c'est le dernier administrateur actif.`,
  validation_error: msg`Certains champs sont invalides.`,
  rate_limited: msg`Trop de tentatives. Réessayez dans quelques minutes.`,
  not_found: msg`Cette conversation n'existe pas ou a été supprimée.`,
  quota_exceeded: msg`Quota de questions atteint pour aujourd'hui. Il sera remis à zéro demain.`,
  budget_exhausted: msg`L'assistant a atteint son budget du mois. Il sera de nouveau disponible le mois prochain.`,
  panel_filter_unavailable: msg`Le filtre par panel n'est pas encore disponible dans l'assistant.`,
  assistant_busy: msg`L'assistant traite beaucoup de questions. Réessayez dans quelques secondes.`,
  assistant_unavailable: msg`L'assistant ne répond pas pour le moment. Votre question n'a pas été décomptée.`,
  index_building: msg`La base de fiches est en cours de construction. Réessayez plus tard.`,
  unavailable: msg`Service momentanément indisponible. Réessayez.`,
  internal: msg`Erreur inattendue. Elle a été signalée.`,
}

/** Message descriptor for any thrown value; unknown errors fall back to `internal`. */
export function errorMessage(error: unknown): MessageDescriptor {
  if (error instanceof ApiError) return MESSAGES[error.code]
  return MESSAGES.internal
}

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && value in MESSAGES
}
