from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import ConfigDict, Field, model_validator

from core.exceptions import ValidationError
from core.schemas import CamelModel
from features.app_settings.service import RegistrationMode
from features.auth.schemas import Profession
from features.auth.status import AccountStatus

AdminDays = 30
# Same choices as PeriodDays in apps/frontend/src/features/admin/hooks.ts; 1 means today.
ADMIN_PERIOD_DAYS = (1, 7, 30, 90, 365)
AdminUserStatus = Literal["active", "inactive", "pending", "suspended", "rejected"]
# List filters: the display statuses, plus presence among active accounts.
USER_LIST_FILTERS = ("active", "inactive", "online", "offline", "pending", "suspended", "rejected")


class UserSummary(CamelModel):
    id: UUID
    email: str
    full_name: str
    role: Literal["admin", "user"]
    status: AdminUserStatus
    account_status: AccountStatus  # exact step behind "pending": e-mail, profile or review
    profession: Profession | None
    organization: str | None
    created_at: datetime
    last_login_at: datetime | None
    last_activity_at: datetime | None  # latest sign-in, question or sign-out
    online: bool  # a request in the last few minutes (features/auth/presence.py)
    login_count: int
    recent_question_count: int  # questions over the last 30 days
    daily_quota_override: int | None


class UserDetail(UserSummary):
    intended_use: str | None
    email_verified_at: datetime | None
    approved_at: datetime | None
    approved_by: UUID | None
    rejection_reason: str | None
    avatar: str | None = None  # preset icon id or photo data URL, chosen by the user


class UserPage(CamelModel):
    items: list[UserSummary]
    total: int
    limit: int
    offset: int


class UserUpdate(CamelModel):
    """What an admin may change on an account: name, profession and institution are declared by the user only."""

    model_config = ConfigDict(extra="forbid")

    daily_quota_override: int | None = Field(ge=0, le=100_000)


class AuditEntry(CamelModel):
    id: UUID
    actor_id: UUID | None
    actor_email: str | None
    action: str
    target_type: str
    target_id: str
    details: dict[str, Any]
    created_at: datetime


class AuditPage(CamelModel):
    items: list[AuditEntry]
    total: int
    limit: int
    offset: int


class DashboardUserCounts(CamelModel):
    """Regular users only: the admin is a system account."""

    total: int
    active: int
    inactive: int
    online: int
    offline: int
    pending: int
    suspended: int


class RegistrationDay(CamelModel):
    date: date
    count: int


class ActivityDay(CamelModel):
    date: date
    logins: int
    questions: int


class ActivityItem(CamelModel):
    id: UUID
    user_id: UUID
    email: str
    full_name: str
    event_type: Literal["login", "logout", "question"]
    occurred_at: datetime


class ProfessionCount(CamelModel):
    profession: Profession | None  # None: not filled in yet
    count: int


class AdminDashboard(CamelModel):
    users: DashboardUserCounts
    professions: list[ProfessionCount]
    registrations: list[RegistrationDay]
    activity: list[ActivityDay]
    recent_activities: list[AuditEntry]
    recent_platform_activity: list[ActivityItem]
    period_days: int
    active_within_days: int = AdminDays


class ActivitySummary(CamelModel):
    total_events: int
    login_count: int
    question_count: int
    session_count: int
    active_users: int
    inactive_users: int
    questioning_users: int  # asked at least one question in the period
    median_session_minutes: float | None


class HeatCell(CamelModel):
    """Questions on one ISO weekday (1 = Monday) at one hour, UTC."""

    weekday: int
    hour: int
    questions: int


class SessionItem(CamelModel):
    """From a sign-in to the next one; it ends with the last question or the sign-out."""

    user_id: UUID
    email: str
    full_name: str
    started_at: datetime
    questions: int
    duration_minutes: float | None  # None: nothing happened after the sign-in


class ActivityPage(CamelModel):
    period_days: int
    summary: ActivitySummary
    items: list[ActivityItem]
    inactive_users: list[UserSummary]
    heatmap: list[HeatCell]
    sessions: list[SessionItem]


class AnalyticsDay(CamelModel):
    date: date
    requests: int
    errors: int
    cost_usd: float
    average_latency_ms: float | None


class AnalyticsModel(CamelModel):
    model: str
    requests: int
    cost_usd: float
    average_latency_ms: float | None


class AdminAnalytics(CamelModel):
    period_days: int
    requests: int
    success_rate: float
    average_latency_ms: float | None
    p95_latency_ms: float | None
    total_cost_usd: float
    by_day: list[AnalyticsDay]
    by_model: list[AnalyticsModel]


PresencePeriod = Literal["day", "week", "month"]


class PresencePoint(CamelModel):
    at: datetime  # start of the hour (day) or of the day (week, month)
    users: int  # distinct users with any activity in that slot


class PresenceSeries(CamelModel):
    period: PresencePeriod
    points: list[PresencePoint]


class SettingsPatch(CamelModel):
    registration_mode: RegistrationMode | None = None
    default_daily_quota: int | None = Field(default=None, ge=0, le=100_000)
    monthly_budget_usd: Decimal | None = Field(default=None, ge=0, le=1_000_000)
    conversation_retention_days: int | None = Field(default=None, ge=1, le=36_500)

    @model_validator(mode="after")
    def require_changes(self) -> "SettingsPatch":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided")
        non_nullable = {
            "registration_mode",
            "default_daily_quota",
            "monthly_budget_usd",
        }
        if any(getattr(self, name) is None for name in self.model_fields_set & non_nullable):
            raise ValueError("Setting values cannot be null")
        return self


class SettingsResponse(CamelModel):
    registration_mode: RegistrationMode
    default_daily_quota: int
    monthly_budget_usd: float
    conversation_retention_days: int | None
    updated_at: datetime
    updated_by: UUID | None


def validate_admin_days(days: int) -> int:
    if days not in ADMIN_PERIOD_DAYS:
        raise ValidationError(f"days must be one of {', '.join(map(str, ADMIN_PERIOD_DAYS))}")
    return days


def validate_account_status(status: str | None) -> str | None:
    if status is not None and status not in USER_LIST_FILTERS:
        raise ValidationError(f"status must be one of: {', '.join(sorted(USER_LIST_FILTERS))}")
    return status
