from datetime import date, datetime
from decimal import Decimal
from re import fullmatch
from typing import Any, Literal
from uuid import UUID

from pydantic import Field, field_validator, model_validator

from core.exceptions import ValidationError
from core.schemas import CamelModel
from features.app_settings.service import RegistrationMode
from features.auth.schemas import Profession

AdminDays = 30
AdminUserStatus = Literal["active", "inactive", "pending", "suspended", "rejected"]


class UserSummary(CamelModel):
    id: UUID
    email: str
    full_name: str
    role: Literal["admin", "user"]
    status: AdminUserStatus
    profession: Profession | None
    organization: str | None
    created_at: datetime
    last_login_at: datetime | None
    login_count: int
    daily_quota_override: int | None


class UserDetail(UserSummary):
    intended_use: str | None
    email_verified_at: datetime | None
    approved_at: datetime | None
    approved_by: UUID | None
    rejection_reason: str | None


class UserPage(CamelModel):
    items: list[UserSummary]
    total: int
    limit: int
    offset: int


class UserUpdate(CamelModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    profession: Profession | None = None
    organization: str | None = Field(default=None, max_length=255)
    daily_quota_override: int | None = Field(default=None, ge=0, le=100_000)

    @model_validator(mode="after")
    def require_changes(self) -> "UserUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided")
        if "full_name" in self.model_fields_set and self.full_name is None:
            raise ValueError("fullName cannot be null")
        return self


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
    total: int
    active: int
    inactive: int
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


class AdminDashboard(CamelModel):
    users: DashboardUserCounts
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


class ActivityPage(CamelModel):
    period_days: int
    summary: ActivitySummary
    items: list[ActivityItem]
    inactive_users: list[UserSummary]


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
    total_cost_usd: float
    by_day: list[AnalyticsDay]
    by_model: list[AnalyticsModel]


class SettingsPatch(CamelModel):
    registration_mode: RegistrationMode | None = None
    allowed_email_domains: list[str] | None = None
    default_daily_quota: int | None = Field(default=None, ge=0, le=100_000)
    monthly_budget_usd: Decimal | None = Field(default=None, ge=0, le=1_000_000)
    conversation_retention_days: int | None = Field(default=None, ge=1, le=36_500)
    banner_message: str | None = Field(default=None, max_length=1000)

    @field_validator("allowed_email_domains")
    @classmethod
    def normalize_domains(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        domains = [domain.strip().lower().lstrip("@") for domain in value]
        if len(domains) > 100:
            raise ValueError("At most 100 email domains may be configured")
        if any(
            not domain
            or len(domain) > 255
            or fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}", domain) is None
            for domain in domains
        ):
            raise ValueError("Email domains must be host names")
        return list(dict.fromkeys(domains))

    @model_validator(mode="after")
    def require_changes(self) -> "SettingsPatch":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided")
        non_nullable = {
            "registration_mode",
            "allowed_email_domains",
            "default_daily_quota",
            "monthly_budget_usd",
        }
        if any(getattr(self, name) is None for name in self.model_fields_set & non_nullable):
            raise ValueError("Setting values cannot be null")
        return self


class SettingsResponse(CamelModel):
    registration_mode: RegistrationMode
    allowed_email_domains: list[str]
    default_daily_quota: int
    monthly_budget_usd: float
    conversation_retention_days: int | None
    banner_message: str
    updated_at: datetime
    updated_by: UUID | None


def validate_admin_days(days: int) -> int:
    if days not in {7, 30, 90, 365}:
        raise ValidationError("days must be one of 7, 30, 90, or 365")
    return days


def validate_account_status(status: str | None) -> str | None:
    allowed = {"active", "inactive", "pending", "suspended", "rejected"}
    if status is not None and status not in allowed:
        raise ValidationError(f"status must be one of: {', '.join(sorted(allowed))}")
    return status
