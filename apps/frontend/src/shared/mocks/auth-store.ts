import type {
  AccessRequest,
  AdminActivityEvent,
  AdminActivityResponse,
  AdminAnalyticsResponse,
  AdminChallenge,
  AdminAuditEntry,
  AdminAuditResponse,
  AdminJsonValue,
  AdminDashboardResponse,
  AdminSession,
  AdminSettings,
  AdminUser,
  AdminUserDetails,
  AdminUserStatus,
  AdminUsersResponse,
  ApiErrorCode,
  DomainAccounts,
  MailboxKind,
  VerifyEmailOutcome,
  ProfileUpdateInput,
  SignInInput,
  SignUpInput,
  User,
} from '@/shared/api/contracts'
import { isPersonalDomain, isProfessionalEmail } from '@/features/auth/email'

/**
 * In-memory stand-in for the backend `auth` feature, used only when VITE_USE_MOCKS=true.
 * It lives on the server (inside server functions) so SSR and the browser see the same session.
 * Passwords are compared in clear text: development data only, reset at every restart.
 * The links the real backend e-mails (verification, reset) are printed on the server console.
 */

type StoredUser = User & {
  password: string
  createdAt: string
  lastLoginAt: string | null
  loginCount: number
  dailyQuotaOverride: number | null
  intendedUse: string | null
  emailVerifiedAt: string | null
  approvedAt: string | null
  approvedBy: string | null
  rejectionReason: string | null
  avatar?: string | null
}

const DEMO_PASSWORD = 'genomica-demo-2026'
const dayMs = 24 * 60 * 60 * 1000
const daysAgo = (days: number) => new Date(Date.now() - days * dayMs).toISOString()

const users = new Map<string, StoredUser>(
  [
    {
      id: 'u-demo',
      email: 'demo@genomica.local',
      fullName: 'A. Diop',
      role: 'user',
      status: 'active',
      profession: 'medical_biologist',
      organization: 'CHU [établissement]',
      password: DEMO_PASSWORD,
      createdAt: daysAgo(34),
      lastLoginAt: daysAgo(1),
      loginCount: 18,
      dailyQuotaOverride: null,
      intendedUse: 'Consultation de variants pour la recherche clinique.',
      emailVerifiedAt: daysAgo(33),
      approvedAt: daysAgo(32),
      approvedBy: 'u-admin',
      rejectionReason: null,
    },
    {
      id: 'u-admin',
      email: 'admin@genomica.local',
      fullName: 'Administrateur',
      role: 'admin',
      status: 'active',
      profession: 'bioinformatician',
      organization: 'Genomica',
      password: DEMO_PASSWORD,
      createdAt: daysAgo(60),
      lastLoginAt: daysAgo(0),
      loginCount: 42,
      dailyQuotaOverride: null,
      intendedUse: null,
      emailVerifiedAt: daysAgo(59),
      approvedAt: daysAgo(58),
      approvedBy: null,
      rejectionReason: null,
    },
    {
      id: 'u-pending',
      email: 'demandeur@genomica.local',
      fullName: 'A. Ndiaye',
      role: 'user',
      status: 'pending_review',
      profession: 'clinical_geneticist',
      organization: 'Centre de génétique',
      password: DEMO_PASSWORD,
      createdAt: daysAgo(2),
      lastLoginAt: null,
      loginCount: 0,
      dailyQuotaOverride: null,
      intendedUse: 'Recherche sur les variants du cancer du sein.',
      emailVerifiedAt: daysAgo(3),
      approvedAt: null,
      approvedBy: null,
      rejectionReason: null,
    },
    {
      id: 'u-suspended',
      email: 'suspendu@genomica.local',
      fullName: 'M. Fall',
      role: 'user',
      status: 'suspended',
      profession: 'researcher',
      organization: 'Institut de recherche',
      password: DEMO_PASSWORD,
      createdAt: daysAgo(50),
      lastLoginAt: daysAgo(45),
      loginCount: 4,
      dailyQuotaOverride: null,
      intendedUse: null,
      emailVerifiedAt: daysAgo(49),
      approvedAt: daysAgo(48),
      approvedBy: 'u-admin',
      rejectionReason: null,
    },
    {
      id: 'u-inactive',
      email: 'inactif@genomica.local',
      fullName: 'S. Diallo',
      role: 'user',
      status: 'active',
      profession: 'bioinformatician',
      organization: 'Laboratoire de bioinformatique',
      password: DEMO_PASSWORD,
      createdAt: daysAgo(70),
      lastLoginAt: daysAgo(42),
      loginCount: 2,
      dailyQuotaOverride: null,
      intendedUse: null,
      emailVerifiedAt: daysAgo(69),
      approvedAt: daysAgo(68),
      approvedBy: 'u-admin',
      rejectionReason: null,
    },
  ].map((u) => [u.email, u as StoredUser]),
)

const sessions = new Map<string, string>()
const activityEvents: AdminActivityEvent[] = [
  { id: 'event-demo-login', userId: 'u-demo', email: 'demo@genomica.local', fullName: 'A. Diop', eventType: 'login', occurredAt: daysAgo(1) },
  { id: 'event-demo-question', userId: 'u-demo', email: 'demo@genomica.local', fullName: 'A. Diop', eventType: 'question', occurredAt: daysAgo(1) },
  { id: 'event-admin-login', userId: 'u-admin', email: 'admin@genomica.local', fullName: 'Administrateur', eventType: 'login', occurredAt: daysAgo(0) },
]
const auditEvents: AdminAuditEntry[] = []
let adminSettings: AdminSettings = {
  registrationMode: 'admin_review',
  allowedEmailDomains: [],
  defaultDailyQuota: 20,
  monthlyBudgetUsd: 50,
  conversationRetentionDays: null,
  bannerMessage: '',
  updatedAt: null,
  updatedBy: null,
}
// One-time links: token -> e-mail.
const verificationTokens = new Map<string, string>()
const resetTokens = new Map<string, string>()

const SIGN_IN_STATUSES: ReadonlySet<User['status']> = new Set(['active'])

const STATUS_ERRORS: Partial<Record<User['status'], ApiErrorCode>> = {
  pending_review: 'account_pending_review',
  pending_activation: 'account_pending_activation',
  rejected: 'account_rejected',
  suspended: 'account_suspended',
}

function publicUser({ password: _password, createdAt: _createdAt, ...user }: StoredUser): User {
  const { id, email, fullName, role, status, profession, organization } = user
  return { id, email, fullName, role, status, profession, organization }
}

export type MockResult<T> = { ok: true; value: T } | { ok: false; code: ApiErrorCode }

export function mockSignIn(input: SignInInput): MockResult<{ user: User; token: string }> {
  const stored = users.get(input.email.trim().toLowerCase())
  if (!stored || stored.password !== input.password) return { ok: false, code: 'invalid_credentials' }
  if (stored.role === 'admin') return { ok: false, code: 'admin_sign_in_required' }
  const blocked = STATUS_ERRORS[stored.status]
  if (blocked) return { ok: false, code: blocked }
  stored.lastLoginAt = new Date().toISOString()
  stored.loginCount += 1
  recordActivity(stored, 'login')
  const token = crypto.randomUUID()
  sessions.set(token, stored.email)
  return { ok: true, value: { user: publicUser(stored), token } }
}

// Admin page: no authenticator app in mock mode, the demo code stands in for it (enrolment is backend-only).
export const DEMO_ADMIN_CODE = '123456'

export function mockAdminStart(input: { email: string; password: string }): MockResult<AdminChallenge> {
  const stored = users.get(input.email.trim().toLowerCase())
  const ok = stored && stored.password === input.password && stored.role === 'admin' && stored.status === 'active'
  return ok ? { ok: true, value: { challenge: stored.email, step: 'verify' } } : { ok: false, code: 'invalid_credentials' }
}

export function mockAdminVerify(challenge: string, code: string): MockResult<{ session: AdminSession; token: string }> {
  const stored = users.get(challenge)
  if (!stored || stored.role !== 'admin') return { ok: false, code: 'invalid_credentials' }
  if (code !== DEMO_ADMIN_CODE) return { ok: false, code: 'invalid_mfa_code' }
  stored.lastLoginAt = new Date().toISOString()
  stored.loginCount += 1
  recordActivity(stored, 'login')
  const token = crypto.randomUUID()
  sessions.set(token, stored.email)
  return { ok: true, value: { session: { user: publicUser(stored), recoveryCodes: [] }, token } }
}

export function mockSignUp(input: SignUpInput): MockResult<null> {
  const email = input.email.trim().toLowerCase()
  if (adminSettings.registrationMode === 'invite_only') {
    return { ok: false, code: 'registration_closed' }
  }
  const domain = email.slice(email.lastIndexOf('@') + 1)
  // Same rule as the backend: a listed institution skips the review, a personal mailbox never does.
  const autoApproved = adminSettings.registrationMode === 'open_domains' &&
    adminSettings.allowedEmailDomains.includes(domain) && !isPersonalDomain(domain)
  // Same answer whether the address exists or not, as the real backend does.
  if (!users.has(email)) {
    users.set(email, {
      id: crypto.randomUUID(),
      email,
      fullName: '',
      role: 'user',
      status: autoApproved ? 'pending_activation' : 'pending_review',
      profession: null,
      organization: null,
      password: input.password,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      loginCount: 0,
      dailyQuotaOverride: null,
      intendedUse: null,
      emailVerifiedAt: null,
      approvedAt: autoApproved ? new Date().toISOString() : null,
      approvedBy: null,
      rejectionReason: null,
    })
  }
  if (users.get(email)?.status === 'pending_activation') issueLink(verificationTokens, email, 'verify-email')
  return { ok: true, value: null }
}

export function mockUserForToken(token: string | undefined): User | null {
  if (!token) return null
  const email = sessions.get(token)
  const stored = email ? users.get(email) : undefined
  return stored && SIGN_IN_STATUSES.has(stored.status) ? publicUser(stored) : null
}

function activeSessionUser(token: string | undefined): StoredUser | undefined {
  const email = token ? sessions.get(token) : undefined
  const stored = email ? users.get(email) : undefined
  return stored?.status === 'active' ? stored : undefined
}

export function mockGetAvatar(token: string | undefined): string | null {
  return activeSessionUser(token)?.avatar ?? null
}

/** Kept as sent: the real backend re-encodes photos, the mock only stores them. */
export function mockSetAvatar(
  token: string | undefined,
  input: { preset: string } | { image: string },
): MockResult<string> {
  const stored = activeSessionUser(token)
  if (!stored) return { ok: false, code: 'forbidden' }
  stored.avatar = 'image' in input ? input.image : input.preset
  return { ok: true, value: stored.avatar }
}

export function mockRemoveAvatar(token: string | undefined): MockResult<null> {
  const stored = activeSessionUser(token)
  if (!stored) return { ok: false, code: 'forbidden' }
  stored.avatar = null
  return { ok: true, value: null }
}

export function mockUpdateProfile(
  token: string | undefined,
  input: ProfileUpdateInput,
): MockResult<User> {
  const email = token ? sessions.get(token) : undefined
  const stored = email ? users.get(email) : undefined
  if (!stored || stored.status !== 'active') return { ok: false, code: 'forbidden' }
  // An omitted field stays as it is, like PATCH /api/auth/me.
  stored.fullName = input.fullName
  if (input.profession) stored.profession = input.profession
  if (input.organization) stored.organization = input.organization
  return { ok: true, value: publicUser(stored) }
}

function issueLink(store: Map<string, string>, email: string, page: string): void {
  const token = crypto.randomUUID()
  store.set(token, email)
  console.info(`[mock e-mail] ${email}: /fr/${page}?token=${token}`)
}

function consume(store: Map<string, string>, token: string): StoredUser | undefined {
  const email = store.get(token)
  store.delete(token)
  return email ? users.get(email) : undefined
}

export function mockResendVerification(email: string): void {
  const normalized = email.trim().toLowerCase()
  if (users.get(normalized)?.status === 'pending_activation') issueLink(verificationTokens, normalized, 'verify-email')
}

/** Same rule as the backend: the link of the approval e-mail opens the account, once. */
export function mockVerifyEmail(token: string): MockResult<VerifyEmailOutcome> {
  const stored = consume(verificationTokens, token)
  if (!stored || stored.status !== 'pending_activation') return { ok: false, code: 'invalid_token' }
  stored.status = 'active'
  stored.emailVerifiedAt = new Date().toISOString()
  recordAudit(stored.id, 'user.activate', stored.id, {})
  return { ok: true, value: 'active' }
}

export function mockForgotPassword(email: string): void {
  const normalized = email.trim().toLowerCase()
  const stored = users.get(normalized)
  if (stored && SIGN_IN_STATUSES.has(stored.status)) issueLink(resetTokens, normalized, 'reset-password')
}

export function mockResetPassword(token: string, password: string): MockResult<null> {
  const stored = consume(resetTokens, token)
  if (!stored) return { ok: false, code: 'invalid_token' }
  stored.password = password
  for (const [session, email] of sessions) if (email === stored.email) sessions.delete(session)
  return { ok: true, value: null }
}

export function mockAccessRequests(): AccessRequest[] {
  return [...users.values()]
    .filter((u) => u.status === 'pending_review')
    .map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      profession: u.profession,
      organization: u.organization,
      intendedUse: u.intendedUse,
      emailVerifiedAt: u.emailVerifiedAt,
      createdAt: u.createdAt,
    }))
}

export function mockDecide(id: string, decision: 'approve' | 'reject', actorId = 'u-admin'): MockResult<null> {
  const stored = [...users.values()].find((u) => u.id === id)
  if (!stored) return { ok: false, code: 'not_found' }
  if (stored.status !== 'pending_review') return { ok: false, code: 'invalid_transition' }
  stored.status = decision === 'approve' ? 'pending_activation' : 'rejected'
  if (decision === 'approve') {
    stored.approvedAt = new Date().toISOString()
    stored.approvedBy = actorId
    issueLink(verificationTokens, stored.email, 'verify-email')
  }
  recordAudit(actorId, `user.${decision}`, stored.id, { withReason: decision === 'reject' })
  return { ok: true, value: null }
}

export function mockSignOut(token: string | undefined): void {
  if (!token) return
  const email = sessions.get(token)
  const stored = email ? users.get(email) : undefined
  if (stored) recordActivity(stored, 'logout')
  sessions.delete(token)
}

export function mockRecordQuestion(userId: string): void {
  const stored = [...users.values()].find((user) => user.id === userId)
  if (stored) recordActivity(stored, 'question')
}

export function mockAdminListUsers(input: {
  query: string
  status?: AdminUserStatus
  mailbox?: MailboxKind
  limit: number
  offset: number
}): AdminUsersResponse {
  const query = input.query.toLocaleLowerCase()
  const filtered = [...users.values()]
    .filter((user) => !input.status || toAdminUser(user).status === input.status)
    .filter((user) => !input.mailbox || toAdminUser(user).personalEmail === (input.mailbox === 'personal'))
    .filter((user) => !query || `${user.fullName} ${user.email}`.toLocaleLowerCase().includes(query))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return {
    items: filtered.slice(input.offset, input.offset + input.limit).map(toAdminUser),
    total: filtered.length,
    limit: input.limit,
    offset: input.offset,
  }
}

export function mockAdminGetUser(id: string): AdminUserDetails | null {
  const stored = [...users.values()].find((user) => user.id === id)
  return stored ? toAdminUserDetails(stored) : null
}

export function mockAdminUpdateUser(
  id: string,
  updates: Pick<AdminUser, 'dailyQuotaOverride'>,
  actorId: string,
): MockResult<null> {
  const stored = [...users.values()].find((user) => user.id === id)
  if (!stored) return { ok: false, code: 'not_found' }
  const fields = Object.keys(updates)
  if (fields.length === 0) return { ok: false, code: 'validation_error' }
  const changedFields = fields.filter((field) => stored[field as keyof StoredUser] !== updates[field as keyof typeof updates])
  if (changedFields.length === 0) return { ok: true, value: null }
  Object.assign(stored, updates)
  recordAudit(actorId, 'user.update', stored.id, { fields: changedFields })
  return { ok: true, value: null }
}

export function mockAdminSetUserStatus(
  id: string,
  action: 'suspend' | 'activate',
  actorId: string,
): MockResult<null> {
  const stored = [...users.values()].find((user) => user.id === id)
  if (!stored) return { ok: false, code: 'not_found' }
  if (action === 'suspend' && stored.status !== 'active') return { ok: false, code: 'invalid_transition' }
  if (action === 'activate' && stored.status !== 'suspended') return { ok: false, code: 'invalid_transition' }
  if (stored.role === 'admin' && action === 'suspend' && activeAdminCount() <= 1) {
    return { ok: false, code: 'last_admin' }
  }
  stored.status = action === 'suspend' ? 'suspended' : 'active'
  if (action === 'suspend') {
    for (const [token, email] of sessions) if (email === stored.email) sessions.delete(token)
  }
  recordAudit(actorId, action === 'suspend' ? 'user.suspend' : 'user.reactivate', stored.id, {})
  return { ok: true, value: null }
}

export function mockAdminDeleteUser(id: string, actorId: string): MockResult<null> {
  const entry = [...users.entries()].find(([, user]) => user.id === id)
  if (!entry) return { ok: false, code: 'not_found' }
  const [email, stored] = entry
  if (stored.id === actorId) return { ok: false, code: 'forbidden' }
  if (stored.role === 'admin' && stored.status === 'active' && activeAdminCount() <= 1) {
    return { ok: false, code: 'last_admin' }
  }
  users.delete(email)
  for (const [token, sessionEmail] of sessions) if (sessionEmail === email) sessions.delete(token)
  activityEvents.splice(0, activityEvents.length, ...activityEvents.filter((event) => event.userId !== id))
  recordAudit(actorId, 'user.delete', id, {})
  return { ok: true, value: null }
}

export function mockAdminDashboard(days: 1 | 7 | 30 | 90 | 365): AdminDashboardResponse {
  const now = Date.now()
  const accounts = [...users.values()]
  const activeUsers = accounts.filter((user) => user.status === 'active')
  const activeWithinDays = days
  const activeCutoff = now - activeWithinDays * dayMs
  const withinRange = activityEvents.filter((event) => Date.parse(event.occurredAt) >= startOfPeriod(days).getTime())
  const registrations = countByDate(accounts.map((user) => user.createdAt), days)
  const activity = Array.from({ length: days }, (_, index) => {
    const date = dateForOffset(days - index - 1)
    const events = withinRange.filter((event) => event.occurredAt.slice(0, 10) === date)
    return {
      date,
      logins: events.filter((event) => event.eventType === 'login').length,
      questions: events.filter((event) => event.eventType === 'question').length,
    }
  })

  return {
    users: {
      total: accounts.length,
      active: activeUsers.filter((user) => user.lastLoginAt !== null && Date.parse(user.lastLoginAt) >= activeCutoff).length,
      inactive: activeUsers.filter((user) => user.lastLoginAt === null || Date.parse(user.lastLoginAt) < activeCutoff).length,
      pending: accounts.filter((user) => user.status === 'pending_review').length,
      suspended: accounts.filter((user) => user.status === 'suspended').length,
    },
    registrations,
    activity,
    recentActivities: mockAdminAudit({ limit: 6, offset: 0 }).items,
    recentPlatformActivity: [...activityEvents]
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 6),
    periodDays: days,
    activeWithinDays,
  }
}

export function mockAdminActivity(days: 1 | 7 | 30 | 90 | 365): AdminActivityResponse {
  const cutoff = startOfPeriod(days).getTime()
  const events = activityEvents
    .filter((event) => Date.parse(event.occurredAt) >= cutoff)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  const activeWithinDays = Date.now() - days * dayMs
  const activeUsers = [...users.values()].filter(
    (user) => user.status === 'active' && user.lastLoginAt !== null && Date.parse(user.lastLoginAt) >= activeWithinDays,
  ).length
  const inactiveUsers = [...users.values()].filter(
    (user) => user.status === 'active' && (user.lastLoginAt === null || Date.parse(user.lastLoginAt) < activeWithinDays),
  ).length
  const loginCount = events.filter((event) => event.eventType === 'login').length
  const questionCount = events.filter((event) => event.eventType === 'question').length
  return {
    periodDays: days,
    summary: {
      totalEvents: events.length,
      loginCount,
      questionCount,
      sessionCount: loginCount,
      activeUsers,
      inactiveUsers,
    },
    items: events.slice(0, 100),
    inactiveUsers: [...users.values()]
      .filter((user) => user.status === 'active' && (user.lastLoginAt === null || Date.parse(user.lastLoginAt) < activeWithinDays))
      .sort((a, b) => (a.lastLoginAt ?? '').localeCompare(b.lastLoginAt ?? ''))
      .slice(0, 100)
      .map(toAdminUser),
  }
}

export function mockAdminAnalytics(days: 1 | 7 | 30 | 90 | 365): AdminAnalyticsResponse {
  const cutoff = startOfPeriod(days).getTime()
  const questions = activityEvents.filter(
    (event) => event.eventType === 'question' && Date.parse(event.occurredAt) >= cutoff,
  )
  const counts = countByDate(questions.map((event) => event.occurredAt), days)
  return {
    periodDays: days,
    requests: questions.length,
    successRate: questions.length ? 1 : 0,
    averageLatencyMs: questions.length ? 1400 : null,
    totalCostUsd: 0,
    byDay: counts.map(({ date, count }) => ({
      date,
      requests: count,
      errors: 0,
      costUsd: 0,
      averageLatencyMs: count ? 1400 : null,
    })),
    byModel: questions.length
      ? [{ model: 'mock', requests: questions.length, costUsd: 0, averageLatencyMs: 1400 }]
      : [],
  }
}

export function mockAdminAudit(input: { limit: number; offset: number; target?: string }): AdminAuditResponse {
  const sorted = auditEvents
    .filter((event) => !input.target || event.targetId === input.target)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return {
    items: sorted.slice(input.offset, input.offset + input.limit),
    total: sorted.length,
    limit: input.limit,
    offset: input.offset,
  }
}

export function mockAdminGetSettings(): AdminSettings {
  return { ...adminSettings, allowedEmailDomains: [...adminSettings.allowedEmailDomains] }
}

export function mockAdminSaveSettings(settings: Omit<AdminSettings, 'updatedAt' | 'updatedBy'>, actorId: string): void {
  const changedFields = Object.keys(settings).filter((key) => {
    const current = adminSettings[key as keyof typeof adminSettings]
    const next = settings[key as keyof typeof settings]
    return JSON.stringify(current) !== JSON.stringify(next)
  })
  if (changedFields.length === 0) return
  adminSettings = {
    ...settings,
    allowedEmailDomains: [...settings.allowedEmailDomains],
    updatedAt: new Date().toISOString(),
    updatedBy: actorId,
  }
  recordAudit(actorId, 'settings.update', 'app_settings', { fields: changedFields })
}

function toAdminUser(user: StoredUser): AdminUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: adminUserStatus(user),
    accountStatus: user.status,
    profession: user.profession,
    organization: user.organization,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    loginCount: user.loginCount,
    dailyQuotaOverride: user.dailyQuotaOverride,
    personalEmail: !isProfessionalEmail(user.email),
  }
}

function adminUserStatus(user: StoredUser): AdminUserStatus {
  if (user.status === 'active') {
    const activeCutoff = Date.now() - 30 * dayMs
    return user.lastLoginAt !== null && Date.parse(user.lastLoginAt) >= activeCutoff ? 'active' : 'inactive'
  }
  if (user.status === 'pending_review' || user.status === 'pending_activation') {
    return 'pending'
  }
  return user.status
}

function toAdminUserDetails(user: StoredUser): AdminUserDetails {
  return {
    ...toAdminUser(user),
    intendedUse: user.intendedUse,
    emailVerifiedAt: user.emailVerifiedAt,
    approvedAt: user.approvedAt,
    approvedBy: user.approvedBy,
    rejectionReason: user.rejectionReason,
    avatar: user.avatar ?? null,
  }
}

const domainOf = (email: string) => email.slice(email.lastIndexOf('@') + 1)

export function mockDomainAccounts(domain: string): DomainAccounts {
  const accounts = [...users.values()].filter((user) => user.role === 'user' && domainOf(user.email) === domain)
  return {
    domain,
    active: accounts.filter((user) => user.status === 'active').length,
    pending: accounts.filter((user) => user.status === 'pending_review' || user.status === 'pending_activation').length,
  }
}

/** Same rules as AdminService.suspend_domain: personal domains only, and only once the domain is closed. */
export function mockSuspendDomain(domain: string, actorId: string): MockResult<number> {
  if (!isPersonalDomain(domain)) return { ok: false, code: 'validation_error' }
  if (adminSettings.allowedEmailDomains.includes(domain)) return { ok: false, code: 'domain_still_allowed' }
  const targets = [...users.values()].filter(
    (user) => user.role === 'user' && user.status === 'active' && domainOf(user.email) === domain,
  )
  for (const user of targets) {
    user.status = 'suspended'
    recordAudit(actorId, 'user.suspend', user.id, { closed_domain: domain })
  }
  return { ok: true, value: targets.length }
}

function activeAdminCount(): number {
  return [...users.values()].filter((user) => user.role === 'admin' && user.status === 'active').length
}

function recordActivity(user: StoredUser, eventType: AdminActivityEvent['eventType']): void {
  activityEvents.push({
    id: crypto.randomUUID(),
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    eventType,
    occurredAt: new Date().toISOString(),
  })
}

function recordAudit(actorId: string, action: string, targetId: string, details: Record<string, AdminJsonValue>): void {
  const actor = [...users.values()].find((user) => user.id === actorId)
  auditEvents.push({
    id: crypto.randomUUID(),
    actorId,
    actorEmail: actor?.email ?? null,
    action,
    targetType: targetId === 'app_settings' ? 'settings' : 'user',
    targetId,
    details,
    createdAt: new Date().toISOString(),
  })
}

function startOfPeriod(days: number): Date {
  const date = new Date(Date.now() - (days - 1) * dayMs)
  date.setUTCHours(0, 0, 0, 0)
  return date
}

function dateForOffset(daysAgoValue: number): string {
  const date = new Date(Date.now() - daysAgoValue * dayMs)
  return date.toISOString().slice(0, 10)
}

function countByDate(timestamps: string[], days: number): Array<{ date: string; count: number }> {
  const counts = new Map<string, number>()
  for (const timestamp of timestamps) {
    const date = timestamp.slice(0, 10)
    if (Date.parse(`${date}T00:00:00Z`) >= startOfPeriod(days).getTime()) {
      counts.set(date, (counts.get(date) ?? 0) + 1)
    }
  }
  return Array.from({ length: days }, (_, index) => {
    const date = dateForOffset(days - index - 1)
    return { date, count: counts.get(date) ?? 0 }
  })
}
