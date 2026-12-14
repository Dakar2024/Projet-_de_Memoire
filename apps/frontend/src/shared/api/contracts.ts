/**
 * Types of the Genomica backend contract (apps/backend/MODELISATION_BACKEND.md).
 * The frontend only talks to that backend; it never calls the RAG API directly.
 */

export type AccountStatus = 'pending_review' | 'pending_activation' | 'active' | 'rejected' | 'suspended'

export type Role = 'user' | 'admin'

export const PROFESSIONS = [
  'medical_biologist',
  'clinical_geneticist',
  'genetic_counselor',
  'oncologist',
  'hematologist',
  'pediatrician',
  'bioinformatician',
  'researcher',
  'lab_technician',
  'intern',
  'teacher',
  'student',
  'other',
] as const
export type Profession = (typeof PROFESSIONS)[number]

export type User = {
  id: string
  email: string
  fullName: string
  role: Role
  status: AccountStatus
  /** Asked at sign-up; null for accounts created before the form asked for it. */
  profession: Profession | null
  organization: string | null
}

/** PATCH /api/auth/me: the name is required, profession and institution are optional until the user sets them. */
export type ProfileUpdateInput = {
  fullName: string
  profession?: Profession
  organization?: string
}

/** Outcome of the verification link: the request waits for the admin, or the account opens (listed institution). */
export type VerifyEmailOutcome = 'active'

/** A completed profile waiting for an admin decision (GET /api/admin/requests). */
export type AccessRequest = {
  id: string
  email: string
  fullName: string
  profession: Profession | null
  organization: string | null
  intendedUse: string | null
  emailVerifiedAt: string | null
  createdAt: string
}

export type AdminUser = {
  id: string
  email: string
  fullName: string
  role: Role
  status: AdminUserStatus
  /** Exact step behind "pending": e-mail to confirm, profile to complete, or review. */
  accountStatus: AccountStatus
  profession: Profession | null
  organization: string | null
  createdAt: string
  lastLoginAt: string | null
  /** Latest sign-in, question or sign-out. */
  lastActivityAt: string | null
  /** A request in the last few minutes (apps/backend/features/auth/presence.py). */
  online: boolean
  loginCount: number
  /** Questions over the last 30 days. */
  recentQuestionCount: number
  dailyQuotaOverride: number | null
}

export type AdminUserStatus = 'active' | 'inactive' | 'pending' | 'suspended' | 'rejected'

/** Users list filters: the display statuses, plus presence among active accounts. */
export type AdminUserFilter = AdminUserStatus | 'online' | 'offline'

export type AdminUserDetails = AdminUser & {
  intendedUse: string | null
  emailVerifiedAt: string | null
  approvedAt: string | null
  approvedBy: string | null
  rejectionReason: string | null
  /** Preset icon id or photo data URL chosen by the user; the admin can only see it. */
  avatar: string | null
}

export type AdminUsersResponse = {
  items: AdminUser[]
  total: number
  limit: number
  offset: number
}

export type AdminAuditEntry = {
  id: string
  actorId: string | null
  actorEmail: string | null
  action: string
  targetType: string | null
  targetId: string | null
  details: Record<string, AdminJsonValue>
  createdAt: string
}

export type AdminJsonValue = string | number | boolean | null | AdminJsonValue[] | { [key: string]: AdminJsonValue }

export type AdminActivityEvent = {
  id: string
  userId: string | null
  email: string | null
  fullName: string | null
  eventType: 'login' | 'logout' | 'question' | string
  occurredAt: string
}

export type AdminActivityResponse = {
  periodDays: number
  summary: {
    totalEvents: number
    loginCount: number
    questionCount: number
    sessionCount: number
    activeUsers: number
    inactiveUsers: number
    /** Asked at least one question in the period. */
    questioningUsers: number
    medianSessionMinutes: number | null
  }
  items: AdminActivityEvent[]
  inactiveUsers: AdminUser[]
  /** Questions per ISO weekday (1 = Monday) and hour, UTC. */
  heatmap: Array<{ weekday: number; hour: number; questions: number }>
  /** A session runs from a sign-in to the next one. */
  sessions: AdminUsageSession[]
}

export type AdminUsageSession = {
  userId: string
  email: string
  fullName: string
  startedAt: string
  questions: number
  durationMinutes: number | null
}

export type PresencePeriod = 'day' | 'week' | 'month'

/** Distinct users active in each slot: hours over a day, days over a week or a month. */
export type AdminPresenceSeries = {
  period: PresencePeriod
  points: Array<{ at: string; users: number }>
}

export type AdminTimeSeriesPoint = {
  date: string
  count: number
}

export type AdminActivityPoint = {
  date: string
  logins: number
  questions: number
}

export type AdminDashboardResponse = {
  users: {
    total: number
    active: number
    inactive: number
    online: number
    offline: number
    pending: number
    suspended: number
  }
  professions: Array<{ profession: Profession | null; count: number }>
  registrations: AdminTimeSeriesPoint[]
  activity: AdminActivityPoint[]
  recentActivities: AdminAuditEntry[]
  recentPlatformActivity: AdminActivityEvent[]
  periodDays: number
  activeWithinDays: number
}

export type AdminAnalyticsResponse = {
  periodDays: number
  requests: number
  successRate: number
  averageLatencyMs: number | null
  p95LatencyMs: number | null
  totalCostUsd: number
  byDay: Array<{
    date: string
    requests: number
    errors: number
    costUsd: number
    averageLatencyMs: number | null
  }>
  byModel: Array<{
    model: string | null
    requests: number
    costUsd: number
    averageLatencyMs: number | null
  }>
}

export type AdminAuditResponse = {
  items: AdminAuditEntry[]
  total: number
  limit: number
  offset: number
}

export type AdminSettings = {
  /** Every account is reviewed by an admin; invite_only closes new requests. */
  registrationMode: 'admin_review' | 'invite_only'
  defaultDailyQuota: number
  monthlyBudgetUsd: number
  conversationRetentionDays: number | null
  updatedAt: string | null
  updatedBy: string | null
}

export type SignInInput = {
  email: string
  password: string
  remember: boolean
}

/**
 * Access request: e-mail and password only, to keep the form short. Name, profession and institution
 * are completed from the profile once the admin has approved the account.
 * One checkbox covers both the terms and the no-patient-data pledge; the backend stores both dates.
 */
export type SignUpInput = {
  fullName: string
  profession: Profession
  organization: string
  email: string
  password: string
  termsAccepted: true
  noPatientDataPledge: true
}

export type PanelId = 'brca' | 'sickle'

export type PanelSummary = {
  id: PanelId
  genes: string[]
  variantCount: number
}

/** GET /api/panels — public, read from gold/analytique. */
export type PanelsResponse = {
  archive: string
  variantCount: number
  diseaseCount: number
  phenotypeCount: number
  panels: PanelSummary[]
}

/**
 * Assistant answer statuses. The first four are the RAG generation schema; `unverifiable` is set by
 * the RAG itself when the generated text fails its deterministic checks (RAG/src/generation/answer.py).
 */
/** `conversational`: a greeting or a question about Genomica, answered by a fixed text, without sources. */
export type AnswerStatus = 'answered' | 'partial' | 'not_in_sources' | 'out_of_scope' | 'unverifiable' | 'conversational'

export type ScopeReason = 'counting' | 'acmg' | 'frequency' | 'clinical_advice' | 'other' | 'gene_out_of_panel'

/** Frozen copy of a cited ClinVar record, in citation order (`message_sources`). */
export type AnswerSource = {
  rank: number
  /** Cited document: `clinvar:<AlleleID>`, `gene:<symbol>` or `medgen:<CUI>`. */
  docId: string
  gene: string | null
  variant: string | null
  protein: string | null
  significance: string | null
  significanceFr: string | null
  reviewStatus: string | null
  stars: number | null
  clinvarVariationId: string | null
  clinvarUrl: string | null
  /** NCBI page of the RefSeq transcript the variant is written on; null in answers stored before December 2026. */
  refseqUrl: string | null
  archive: string | null
  previousSignificanceFr: string | null
  previousUntil: string | null
}

export type UserMessage = {
  id: string
  role: 'user'
  content: string
  createdAt: string
}

export type AssistantMessage = {
  id: string
  role: 'assistant'
  content: string
  createdAt: string
  status: AnswerStatus
  scopeReason: ScopeReason | null
  history: string[]
  sources: AnswerSource[]
  disclaimer: string
  /** Generation model named in the report; null when the usage record is gone. */
  model: string | null
}

export type ChatMessage = UserMessage | AssistantMessage

export type ConversationSummary = {
  id: string
  title: string
  updatedAt: string
  pinned?: boolean
}

/** GET /api/assistant/conversations — newest first, keyset pagination. */
export type ConversationPage = {
  items: ConversationSummary[]
  nextCursor: string | null
}

/** GET /api/assistant/conversations/{id} */
export type Conversation = ConversationSummary & {
  panel: PanelId | null
  messages: ChatMessage[]
}

/** POST /api/assistant/questions — the RAG has no memory: each question is sent alone. */
export type AskQuestionInput = {
  conversationId?: string
  question: string
  panel?: PanelId
  /** Interface language: the RAG uses it only when the question's own language is unclear. */
  lang?: 'fr' | 'en'
  /** Edit: this question and everything after it are replaced by the new exchange. */
  replaceMessageId?: string
}

export type AskQuestionResponse = {
  conversationId: string
  message: AssistantMessage
  quotaRemaining: number
}

/** Error body shared by every backend route. */
export type ApiErrorBody = {
  error: ApiErrorCode
  message: string
  request_id?: string
}

/** Every `error` value the backend sends (apps/backend/README.md). */
export type ApiErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'invalid_credentials'
  | 'invalid_password'
  | 'admin_sign_in_required'
  | 'invalid_mfa_code'
  | 'mfa_already_enabled'
  | 'mfa_not_enabled'
  | 'account_pending_review'
  | 'account_pending_activation'
  | 'account_rejected'
  | 'account_suspended'
  | 'registration_closed'
  | 'invalid_token'
  | 'invalid_transition'
  | 'last_admin'
  | 'invalid_image'
  | 'validation_error'
  | 'rate_limited'
  | 'not_found'
  | 'quota_exceeded'
  | 'budget_exhausted'
  | 'panel_filter_unavailable'
  | 'assistant_busy'
  | 'assistant_unavailable'
  | 'index_building'
  | 'unavailable'
  | 'internal'

/** Admin sign-in (apps/backend/features/auth/admin_sign_in.py): password, then the authenticator code. */
export type AdminSignInStep = 'enroll' | 'verify'

export interface AdminChallenge {
  challenge: string
  step: AdminSignInStep
}

export interface AdminEnrolment {
  secret: string
  otpauthUri: string
  /** SVG data URI of the QR code. */
  qrCode: string
}

export interface AdminSession {
  user: User
  /** Filled only at enrolment: the one time the recovery codes are shown. */
  recoveryCodes: string[]
}
