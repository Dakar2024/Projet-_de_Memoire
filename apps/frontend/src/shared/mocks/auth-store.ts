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
  AdminPresenceSeries,
  AdminUsageSession,
  PresencePeriod,
  AdminSession,
  AdminSettings,
  AdminUser,
  AdminUserFilter,
  AdminUserDetails,
  AdminUserStatus,
  AdminUsersResponse,
  ApiErrorCode,
  VerifyEmailOutcome,
  ProfileUpdateInput,
  SignInInput,
  SignUpInput,
  User,
} from '@/shared/api/contracts'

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
      id: '00000000-0000-4000-8000-000000000001',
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
      approvedBy: '00000000-0000-4000-8000-000000000002',
      rejectionReason: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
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
      id: '00000000-0000-4000-8000-000000000003',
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
      id: '00000000-0000-4000-8000-000000000004',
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
      approvedBy: '00000000-0000-4000-8000-000000000002',
      rejectionReason: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000005',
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
      approvedBy: '00000000-0000-4000-8000-000000000002',
      rejectionReason: null,
    },
  ].map((u) => [u.email, u as StoredUser]),
)

const sessions = new Map<string, string>()
const activityEvents: AdminActivityEvent[] = [
  { id: 'event-demo-login', userId: '00000000-0000-4000-8000-000000000001', email: 'demo@genomica.local', fullName: 'A. Diop', eventType: 'login', occurredAt: daysAgo(1) },
  { id: 'event-demo-question', userId: '00000000-0000-4000-8000-000000000001', email: 'demo@genomica.local', fullName: 'A. Diop', eventType: 'question', occurredAt: daysAgo(1) },
  { id: 'event-admin-login', userId: '00000000-0000-4000-8000-000000000002', email: 'admin@genomica.local', fullName: 'Administrateur', eventType: 'login', occurredAt: daysAgo(0) },
]
const auditEvents: AdminAuditEntry[] = []
let adminSettings: AdminSettings = {
  registrationMode: 'admin_review',
  defaultDailyQuota: 20,
  monthlyBudgetUsd: 50,
  conversationRetentionDays: null,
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
  // Same answer whether the address exists or not, as the real backend does.
  if (!users.has(email)) {
    users.set(email, {
      id: crypto.randomUUID(),
      email,
      fullName: input.fullName,
      role: 'user',
      status: 'pending_review',
      profession: input.profession,
      organization: input.organization,
      password: input.password,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      loginCount: 0,
      dailyQuotaOverride: null,
      intendedUse: null,
      emailVerifiedAt: null,
      approvedAt: null,
      approvedBy: null,
      rejectionReason: null,
    })
  }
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

export function mockDecide(id: string, decision: 'approve' | 'reject', actorId = '00000000-0000-4000-8000-000000000002'): MockResult<null> {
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
  status?: AdminUserFilter
  limit: number
  offset: number
}): AdminUsersResponse {
  const query = input.query.toLocaleLowerCase()
  const filtered = regularUsers()
    .filter((user) => !input.status || matchesFilter(toAdminUser(user), input.status))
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
  const accounts = regularUsers()
  const activeUsers = accounts.filter((user) => user.status === 'active')
  const online = activeUsers.filter(isOnline).length
  const activeWithinDays = days
  const activeCutoff = now - activeWithinDays * dayMs
  const withinRange = userActivity().filter((event) => Date.parse(event.occurredAt) >= startOfPeriod(days).getTime())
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
      online,
      offline: activeUsers.length - online,
      pending: accounts.filter((user) => user.status === 'pending_review').length,
      suspended: accounts.filter((user) => user.status === 'suspended').length,
    },
    professions: professionCounts(accounts),
    registrations,
    activity,
    recentActivities: mockAdminAudit({ limit: 6, offset: 0 }).items,
    recentPlatformActivity: userActivity()
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 6),
    periodDays: days,
    activeWithinDays,
  }
}

export function mockAdminActivity(days: 1 | 7 | 30 | 90 | 365): AdminActivityResponse {
  const cutoff = startOfPeriod(days).getTime()
  const events = userActivity()
    .filter((event) => Date.parse(event.occurredAt) >= cutoff)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  const activeWithinDays = Date.now() - days * dayMs
  const activeUsers = regularUsers().filter(
    (user) => user.status === 'active' && user.lastLoginAt !== null && Date.parse(user.lastLoginAt) >= activeWithinDays,
  ).length
  const inactiveUsers = regularUsers().filter(
    (user) => user.status === 'active' && (user.lastLoginAt === null || Date.parse(user.lastLoginAt) < activeWithinDays),
  ).length
  const sessions = sessionsOf(cutoff)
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
      questioningUsers: new Set(events.filter((event) => event.eventType === 'question').map((event) => event.userId)).size,
      medianSessionMinutes: median(sessions.flatMap((session) => (session.durationMinutes === null ? [] : [session.durationMinutes]))),
    },
    items: events.slice(0, 100),
    inactiveUsers: regularUsers()
      .filter((user) => user.status === 'active' && (user.lastLoginAt === null || Date.parse(user.lastLoginAt) < activeWithinDays))
      .sort((a, b) => (a.lastLoginAt ?? '').localeCompare(b.lastLoginAt ?? ''))
      .slice(0, 100)
      .map(toAdminUser),
    heatmap: heatmapOf(events),
    sessions: sessions.slice(0, 20),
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
    p95LatencyMs: questions.length ? 2400 : null,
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
  return { ...adminSettings }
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
    lastActivityAt: lastActivityAt(user),
    online: isOnline(user),
    loginCount: user.loginCount,
    recentQuestionCount: activityEvents.filter(
      (event) => event.userId === user.id && event.eventType === 'question' && Date.parse(event.occurredAt) >= Date.now() - 30 * dayMs,
    ).length,
    dailyQuotaOverride: user.dailyQuotaOverride,
  }
}

export function mockAdminPresence(period: PresencePeriod): AdminPresenceSeries {
  const hourly = period === 'day'
  const slotMs = hourly ? 3_600_000 : dayMs
  const count = { day: 24, week: 7, month: 30 }[period]
  const last = new Date()
  last.setMinutes(0, 0, 0)
  if (!hourly) last.setHours(0)
  const events = userActivity()
  return {
    period,
    points: Array.from({ length: count }, (_, index) => {
      const start = last.getTime() - (count - 1 - index) * slotMs
      const users = new Set(
        events
          .filter((event) => Date.parse(event.occurredAt) >= start && Date.parse(event.occurredAt) < start + slotMs)
          .map((event) => event.userId),
      )
      return { at: new Date(start).toISOString(), users: users.size }
    }),
  }
}

function professionCounts(accounts: StoredUser[]): AdminDashboardResponse['professions'] {
  const counts = new Map<StoredUser['profession'], number>()
  for (const user of accounts) counts.set(user.profession, (counts.get(user.profession) ?? 0) + 1)
  return [...counts].map(([profession, count]) => ({ profession, count })).sort((a, b) => b.count - a.count)
}

/** Same rule as the backend: a session runs from a sign-in to the user's next one. */
function sessionsOf(since: number): AdminUsageSession[] {
  const events = userActivity().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  const sessions: AdminUsageSession[] = []
  for (const [index, login] of events.entries()) {
    if (login.eventType !== 'login' || Date.parse(login.occurredAt) < since || login.userId === null) continue
    const next = events.slice(index + 1).find((event) => event.userId === login.userId && event.eventType === 'login')
    const inside = events.filter(
      (event) => event.userId === login.userId && event.eventType !== 'login' &&
        event.occurredAt >= login.occurredAt && (!next || event.occurredAt < next.occurredAt),
    )
    const end = inside.at(-1)?.occurredAt
    sessions.push({
      userId: login.userId,
      email: login.email ?? '',
      fullName: login.fullName ?? '',
      startedAt: login.occurredAt,
      questions: inside.filter((event) => event.eventType === 'question').length,
      durationMinutes: end ? Math.round((Date.parse(end) - Date.parse(login.occurredAt)) / 6_000) / 10 : null,
    })
  }
  return sessions.reverse()
}

function heatmapOf(events: AdminActivityEvent[]): AdminActivityResponse['heatmap'] {
  const cells = new Map<string, number>()
  for (const event of events.filter((item) => item.eventType === 'question')) {
    const date = new Date(event.occurredAt)
    const key = `${date.getUTCDay() || 7}-${date.getUTCHours()}`
    cells.set(key, (cells.get(key) ?? 0) + 1)
  }
  return [...cells].map(([key, questions]) => {
    const [weekday, hour] = key.split('-').map(Number)
    return { weekday, hour, questions }
  })
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Same rule as the backend: the admin is a system account, absent from lists and counters. */
function regularUsers(): StoredUser[] {
  return [...users.values()].filter((user) => user.role === 'user')
}

function userActivity(): AdminActivityEvent[] {
  const ids = new Set(regularUsers().map((user) => user.id))
  return activityEvents.filter((event) => event.userId !== null && ids.has(event.userId))
}

/** Mock presence: an open session stands for a recent request (the backend uses last_seen_at). */
function isOnline(user: StoredUser): boolean {
  return user.status === 'active' && [...sessions.values()].includes(user.email)
}

function lastActivityAt(user: StoredUser): string | null {
  const times = activityEvents.filter((event) => event.userId === user.id).map((event) => event.occurredAt)
  return times.length === 0 ? null : times.reduce((latest, time) => (time > latest ? time : latest))
}

function matchesFilter(user: AdminUser, filter: AdminUserFilter): boolean {
  if (filter === 'online') return user.accountStatus === 'active' && user.online
  if (filter === 'offline') return user.accountStatus === 'active' && !user.online
  return user.status === filter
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
