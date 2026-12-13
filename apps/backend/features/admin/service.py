import json
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import UUID

from piccolo.columns import Column

from core.exceptions import ForbiddenError
from features.admin.schemas import (
    ActivityDay,
    ActivityPage,
    ActivitySummary,
    AdminAnalytics,
    AdminDashboard,
    AdminUserStatus,
    AnalyticsDay,
    AnalyticsModel,
    AuditEntry,
    AuditPage,
    DashboardUserCounts,
    HeatCell,
    PresencePeriod,
    PresencePoint,
    PresenceSeries,
    ProfessionCount,
    RegistrationDay,
    SessionItem,
    SettingsPatch,
    SettingsResponse,
    UserDetail,
    UserPage,
    UserSummary,
    UserUpdate,
    validate_account_status,
    validate_admin_days,
)
from features.app_settings.service import RegistrationMode
from features.app_settings.service import get_settings as current_settings
from features.app_settings.tables import SINGLETON_ID, AppSettings
from features.assistant.threads import escape_like
from features.audit import service as audit
from features.audit.tables import AuditLog
from features.auth import emails
from features.auth.avatar import avatar_value
from features.auth.emails import Mailer
from features.auth.exceptions import LastAdminError, UserNotFoundError
from features.auth.presence import is_online, online_since
from features.auth.schemas import Profession, Role
from features.auth.service import AuthService
from features.auth.status import AccountStatus
from features.auth.tables import User
from features.usage.tables import UsageEvent, UserActivity

ACTIVE_DAYS = 30


def _now() -> datetime:
    return datetime.now(UTC)


def _cutoff(days: int, *, now: datetime | None = None) -> datetime:
    return (now or _now()) - timedelta(days=days)


def _period_start(days: int, *, now: datetime | None = None) -> datetime:
    current_day = (now or _now()).date()
    return datetime.combine(current_day - timedelta(days=days - 1), datetime.min.time(), UTC)


def _json_value(value):
    return json.loads(value) if isinstance(value, str) else value


def _audit_entry(row: dict) -> AuditEntry:
    return AuditEntry(
        id=row["id"],
        actor_id=row["actor_id"],
        actor_email=row["actor_email"],
        action=row["action"],
        target_type=row["target_type"],
        target_id=row["target_id"],
        details=_json_value(row["details"]) or {},
        created_at=row["created_at"],
    )


def _display_status(
    status: str, last_login_at: datetime | None, now: datetime | None = None
) -> AdminUserStatus:
    if status == AccountStatus.ACTIVE.value:
        return "active" if last_login_at is not None and last_login_at >= _cutoff(ACTIVE_DAYS, now=now) else "inactive"
    if status in {
        AccountStatus.PENDING_REVIEW.value,
        AccountStatus.PENDING_ACTIVATION.value,
    }:
        return "pending"
    # Remaining stored values (suspended, rejected) are already display statuses.
    return cast(AdminUserStatus, status)


# The admin is a system account: lists and counters describe the people who use Genomica.
_USERS_ONLY = "u.role = 'user'"
_USER_ROWS_SQL = (
    "SELECT u.id, u.email, u.full_name, u.role, u.status, u.profession, u.organization, "
    "u.created_at, u.last_login_at, u.last_seen_at, u.daily_quota_override, "
    "COALESCE(a.login_count, 0) AS login_count, COALESCE(a.recent_question_count, 0) AS recent_question_count, "
    "a.last_activity_at FROM users u "
    "LEFT JOIN (SELECT \"user\", COUNT(*) FILTER (WHERE event_type = 'login') AS login_count, "
    "COUNT(*) FILTER (WHERE event_type = 'question' AND occurred_at >= NOW() - INTERVAL '30 days') "
    "AS recent_question_count, MAX(occurred_at) AS last_activity_at FROM user_activity GROUP BY \"user\") a "
    "ON a.\"user\" = u.id"
)


def _user_summary(row: dict, now: datetime, status: AdminUserStatus | None = None) -> UserSummary:
    fields = {key: value for key, value in row.items() if key not in ("status", "last_seen_at")}
    return UserSummary(
        **fields,
        status=status or _display_status(row["status"], row["last_login_at"], now),
        account_status=row["status"],
        online=is_online(row["last_seen_at"], now),
    )


async def _audit_rows(limit: int, offset: int = 0, target: UUID | None = None) -> list[AuditEntry]:
    # The target filter feeds the history tab of a user page; without it, the whole journal.
    where, args = ("WHERE a.target_id = {} ", [str(target)]) if target else ("", [])
    rows = await AuditLog.raw(
        "SELECT a.id, a.actor AS actor_id, u.email AS actor_email, a.action, a.target_type, "
        "a.target_id, a.details, a.created_at FROM audit_log a "
        "LEFT JOIN users u ON u.id = a.actor "
        f"{where}ORDER BY a.created_at DESC, a.id DESC LIMIT {{}} OFFSET {{}}",
        *args,
        limit,
        offset,
    )
    return [_audit_entry(row) for row in rows]


async def _user_counts(now: datetime | None = None) -> dict[str, int]:
    now = now or _now()
    cutoff = _cutoff(ACTIVE_DAYS, now=now)
    online = online_since(now)
    rows = await User.raw(
        "SELECT COUNT(*) AS total, "
        "COUNT(*) FILTER (WHERE status = 'active' AND last_login_at >= {}) AS active, "
        "COUNT(*) FILTER (WHERE status = 'active' AND (last_login_at IS NULL OR last_login_at < {})) AS inactive, "
        "COUNT(*) FILTER (WHERE status = 'active' AND last_seen_at >= {}) AS online, "
        "COUNT(*) FILTER (WHERE status = 'active' AND (last_seen_at IS NULL OR last_seen_at < {})) AS offline, "
        "COUNT(*) FILTER (WHERE status = 'pending_review') AS pending, "
        "COUNT(*) FILTER (WHERE status = 'suspended') AS suspended FROM users u WHERE " + _USERS_ONLY,
        cutoff,
        cutoff,
        online,
        online,
    )
    return {key: int(value) for key, value in rows[0].items()}


async def _active_counts(now: datetime | None = None) -> tuple[int, int]:
    counts = await _user_counts(now)
    return counts["active"], counts["inactive"]


# A session runs from a sign-in to the user's next sign-in; it ends with its last question or sign-out.
# LEAD runs over every sign-in so a session that started before the period still bounds the next one.
_SESSIONS_SQL = (
    "WITH logins AS (SELECT a.\"user\", a.occurred_at AS started_at, "
    "LEAD(a.occurred_at) OVER (PARTITION BY a.\"user\" ORDER BY a.occurred_at) AS next_login "
    "FROM user_activity a JOIN users u ON u.id = a.\"user\" WHERE a.event_type = 'login' AND " + _USERS_ONLY + "), "
    "sessions AS (SELECT l.\"user\", l.started_at, "
    "COUNT(e.id) FILTER (WHERE e.event_type = 'question') AS questions, MAX(e.occurred_at) AS ended_at "
    "FROM logins l LEFT JOIN user_activity e ON e.\"user\" = l.\"user\" AND e.event_type <> 'login' "
    "AND e.occurred_at >= l.started_at AND (l.next_login IS NULL OR e.occurred_at < l.next_login) "
    "WHERE l.started_at >= {} GROUP BY l.\"user\", l.started_at) "
)
_RECENT_SESSIONS = 20
# Presence chart: hourly slots over the last day, daily slots over a week or a month.
_PRESENCE_SLOTS: dict[str, tuple[timedelta, int]] = {
    "day": (timedelta(hours=1), 24),
    "week": (timedelta(days=1), 7),
    "month": (timedelta(days=1), 30),
}


def _minutes(start: datetime, end: datetime | None) -> float | None:
    return None if end is None else round((end - start).total_seconds() / 60, 1)


class AdminService:
    def __init__(self, auth: AuthService) -> None:
        self._auth = auth

    async def dashboard(self, days: int) -> AdminDashboard:
        days = validate_admin_days(days)
        now = _now()
        start = _period_start(days, now=now)
        counts = await _user_counts(now)
        registration_rows = await User.raw(
            "SELECT created_at::date AS day, COUNT(*) AS count FROM users u "
            "WHERE created_at >= {} AND " + _USERS_ONLY + " GROUP BY created_at::date ORDER BY day",
            start,
        )
        registrations = {row["day"]: int(row["count"]) for row in registration_rows}
        event_rows = await UserActivity.raw(
            "SELECT occurred_at::date AS day, "
            "COUNT(*) FILTER (WHERE event_type = 'login') AS logins, "
            "COUNT(*) FILTER (WHERE event_type = 'question') AS questions "
            'FROM user_activity a JOIN users u ON u.id = a."user" '
            "WHERE a.occurred_at >= {} AND " + _USERS_ONLY + " GROUP BY occurred_at::date ORDER BY day",
            start,
        )
        activity_by_day = {row["day"]: row for row in event_rows}
        recent_activity_rows = await UserActivity.raw(
            'SELECT a.id, a."user" AS user_id, u.email, u.full_name, a.event_type, a.occurred_at '
            'FROM user_activity a JOIN users u ON u.id = a."user" '
            "WHERE " + _USERS_ONLY + " ORDER BY a.occurred_at DESC, a.id DESC LIMIT 10"
        )
        profession_rows = await User.raw(
            "SELECT u.profession, COUNT(*) AS count FROM users u WHERE " + _USERS_ONLY
            + " GROUP BY u.profession ORDER BY count DESC, u.profession"
        )
        today = now.date()
        dates = [today - timedelta(days=days - index - 1) for index in range(days)]
        return AdminDashboard(
            users=DashboardUserCounts.model_validate(counts),
            professions=[
                ProfessionCount(profession=row["profession"], count=int(row["count"])) for row in profession_rows
            ],
            registrations=[
                RegistrationDay(date=day, count=registrations.get(day, 0)) for day in dates
            ],
            activity=[
                ActivityDay(
                    date=day,
                    logins=int(activity_by_day.get(day, {}).get("logins", 0)),
                    questions=int(activity_by_day.get(day, {}).get("questions", 0)),
                )
                for day in dates
            ],
            recent_activities=await _audit_rows(10),
            recent_platform_activity=recent_activity_rows,
            period_days=days,
            active_within_days=ACTIVE_DAYS,
        )

    async def list_users(self, query: str | None, status: str | None, limit: int, offset: int) -> UserPage:
        status = validate_account_status(status)
        now = _now()
        cutoff = _cutoff(ACTIVE_DAYS, now=now)
        clauses: list[str] = [_USERS_ONLY]
        args: list[object] = []
        if query and query.strip():
            pattern = f"%{escape_like(query.strip())}%"
            args.extend([pattern] * 4)
            clauses.append(
                "(u.email ILIKE {} OR u.full_name ILIKE {} OR u.profession ILIKE {} OR u.organization ILIKE {})"
            )
        if status == "active":
            args.append(cutoff)
            clauses.append("(u.status = 'active' AND u.last_login_at >= {})")
        elif status == "inactive":
            args.append(cutoff)
            clauses.append("(u.status = 'active' AND (u.last_login_at IS NULL OR u.last_login_at < {}))")
        elif status == "online":
            args.append(online_since(now))
            clauses.append("(u.status = 'active' AND u.last_seen_at >= {})")
        elif status == "offline":
            args.append(online_since(now))
            clauses.append("(u.status = 'active' AND (u.last_seen_at IS NULL OR u.last_seen_at < {}))")
        elif status == "pending":
            clauses.append("u.status IN ('pending_review', 'pending_activation')")
        elif status == "suspended":
            clauses.append("u.status = 'suspended'")
        elif status == "rejected":
            clauses.append("u.status = 'rejected'")
        where_sql = f" WHERE {' AND '.join(clauses)}"
        count_rows = await User.raw(f"SELECT COUNT(*) AS total FROM users u{where_sql}", *args)
        # Presence lists by most recent activity (latest first); everyone else in sign-up order.
        order = {
            "online": "u.last_seen_at DESC",
            "offline": "a.last_activity_at DESC NULLS LAST",
        }.get(status or "", "u.created_at DESC")
        rows = await User.raw(
            f"{_USER_ROWS_SQL}{where_sql} ORDER BY {order}, u.id LIMIT {{}} OFFSET {{}}",
            *args,
            limit,
            offset,
        )
        return UserPage(
            items=[_user_summary(row, now) for row in rows],
            total=int(count_rows[0]["total"]),
            limit=limit,
            offset=offset,
        )

    async def get_user(self, user_id: UUID) -> UserDetail:
        user = await User.objects().where(User.id == user_id).first()
        if user is None:
            raise UserNotFoundError(str(user_id))
        counts = await UserActivity.raw(
            "SELECT COUNT(*) FILTER (WHERE event_type = 'login') AS login_count, MAX(occurred_at) AS last_activity_at, "
            "COUNT(*) FILTER (WHERE event_type = 'question' AND occurred_at >= NOW() - INTERVAL '30 days') "
            'AS recent_question_count FROM user_activity WHERE "user" = {}',
            user.id,
        )
        now = _now()
        return UserDetail(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=cast(Role, user.role),
            status=_display_status(user.status, user.last_login_at, now),
            account_status=AccountStatus(user.status),
            profession=cast(Profession | None, user.profession),
            organization=user.organization,
            created_at=user.created_at,
            last_login_at=user.last_login_at,
            login_count=int(counts[0]["login_count"]),
            recent_question_count=int(counts[0]["recent_question_count"]),
            last_activity_at=counts[0]["last_activity_at"],
            online=is_online(user.last_seen_at, now),
            daily_quota_override=user.daily_quota_override,
            intended_use=user.intended_use,
            email_verified_at=user.email_verified_at,
            approved_at=user.approved_at,
            approved_by=user.approved_by,
            rejection_reason=user.rejection_reason,
            avatar=avatar_value(user.avatar_preset, user.avatar_image),
        )

    async def update_user(self, actor: User, user_id: UUID, data: UserUpdate) -> UserDetail:
        mapping = {"daily_quota_override": User.daily_quota_override}
        async with User._meta.db.transaction():
            await User.raw("SELECT id FROM users WHERE id = {} FOR UPDATE", user_id)
            user = await User.objects().where(User.id == user_id).first()
            if user is None:
                raise UserNotFoundError(str(user_id))
            changed_fields = sorted(
                name for name in data.model_fields_set if getattr(data, name) != getattr(user, name)
            )
            changes: dict[Column | str, Any] = {
                mapping[name]: getattr(data, name) for name in changed_fields
            }
            if changes:
                await User.update(changes).where(User.id == user.id).run()
                await audit.record(
                    actor_id=actor.id,
                    action="user.update",
                    target_type="user",
                    target_id=user.id,
                    details={"fields": changed_fields},
                )
        return await self.get_user(user.id)

    async def set_status(self, actor: User, user_id: UUID, target: AccountStatus) -> UserDetail:
        if actor.id == user_id:
            raise ForbiddenError("Un administrateur ne peut pas changer le statut de son propre compte")
        user = await User.objects().where(User.id == user_id).first()
        if user is None:
            raise UserNotFoundError(str(user_id))
        await self._auth.transition(user, target, actor_id=actor.id, by_admin=True)
        return await self.get_user(user.id)

    async def delete_user(self, actor: User, user_id: UUID) -> None:
        # Checked first: deleting one's own account would end the session mid-action.
        if actor.id == user_id:
            raise ForbiddenError("Un administrateur ne peut pas supprimer son propre compte")
        async with User._meta.db.transaction():
            user = await User.objects().where(User.id == user_id).first()
            if user is None:
                raise UserNotFoundError(str(user_id))
            if user.role == "admin" and user.status == AccountStatus.ACTIVE.value:
                await User.raw(
                    "SELECT id FROM users WHERE role = 'admin' AND status = 'active' ORDER BY id FOR UPDATE"
                )
                count = await User.count().where(
                    (User.role == "admin") & (User.status == AccountStatus.ACTIVE.value)
                ).run()
                if count <= 1:
                    raise LastAdminError()
            await audit.record(
                actor_id=actor.id,
                action="user.erase",
                target_type="user",
                target_id=user.id,
            )
            await User.delete().where(User.id == user.id).run()

    async def activity(self, days: int) -> ActivityPage:
        days = validate_admin_days(days)
        now = _now()
        start = _period_start(days, now=now)
        counts = await UserActivity.raw(
            "SELECT COUNT(*) AS total_events, "
            "COUNT(*) FILTER (WHERE event_type = 'login') AS login_count, "
            "COUNT(*) FILTER (WHERE event_type = 'question') AS question_count "
            'FROM user_activity a JOIN users u ON u.id = a."user" WHERE a.occurred_at >= {} AND ' + _USERS_ONLY,
            start,
        )
        active, inactive = await _active_counts(now)
        rows = await UserActivity.raw(
            'SELECT a.id, a."user" AS user_id, u.email, u.full_name, a.event_type, a.occurred_at '
            'FROM user_activity a JOIN users u ON u.id = a."user" '
            "WHERE a.occurred_at >= {} AND " + _USERS_ONLY + " ORDER BY a.occurred_at DESC, a.id DESC LIMIT 100",
            start,
        )
        questioning = await UserActivity.raw(
            'SELECT COUNT(DISTINCT a."user") AS users FROM user_activity a JOIN users u ON u.id = a."user" '
            "WHERE a.event_type = 'question' AND a.occurred_at >= {} AND " + _USERS_ONLY,
            start,
        )
        heat_rows = await UserActivity.raw(
            "SELECT EXTRACT(ISODOW FROM a.occurred_at AT TIME ZONE 'UTC')::int AS weekday, "
            "EXTRACT(HOUR FROM a.occurred_at AT TIME ZONE 'UTC')::int AS hour, COUNT(*) AS questions "
            'FROM user_activity a JOIN users u ON u.id = a."user" '
            "WHERE a.event_type = 'question' AND a.occurred_at >= {} AND " + _USERS_ONLY
            + " GROUP BY 1, 2 ORDER BY 1, 2",
            start,
        )
        median_rows = await UserActivity.raw(
            _SESSIONS_SQL + "SELECT percentile_cont(0.5) WITHIN GROUP "
            "(ORDER BY EXTRACT(EPOCH FROM ended_at - started_at) / 60) AS minutes "
            "FROM sessions WHERE ended_at IS NOT NULL",
            start,
        )
        session_rows = await UserActivity.raw(
            _SESSIONS_SQL + 'SELECT s."user" AS user_id, u.email, u.full_name, s.started_at, s.questions, s.ended_at '
            'FROM sessions s JOIN users u ON u.id = s."user" ORDER BY s.started_at DESC LIMIT {}',
            start,
            _RECENT_SESSIONS,
        )
        inactive_rows = await User.raw(
            f"{_USER_ROWS_SQL} WHERE {_USERS_ONLY} AND u.status = 'active' "
            "AND (u.last_login_at IS NULL OR u.last_login_at < {}) "
            "ORDER BY u.last_login_at ASC NULLS FIRST, u.id LIMIT 100",
            _cutoff(ACTIVE_DAYS, now=now),
        )
        summary = counts[0]
        return ActivityPage(
            period_days=days,
            summary=ActivitySummary(
                total_events=int(summary["total_events"]),
                login_count=int(summary["login_count"]),
                question_count=int(summary["question_count"]),
                session_count=int(summary["login_count"]),
                active_users=active,
                inactive_users=inactive,
                questioning_users=int(questioning[0]["users"]),
                median_session_minutes=(
                    round(float(median_rows[0]["minutes"]), 1) if median_rows[0]["minutes"] is not None else None
                ),
            ),
            items=rows,
            inactive_users=[_user_summary(row, now, status="inactive") for row in inactive_rows],
            heatmap=[HeatCell(**row) for row in heat_rows],
            sessions=[
                SessionItem(
                    user_id=row["user_id"],
                    email=row["email"],
                    full_name=row["full_name"],
                    started_at=row["started_at"],
                    questions=int(row["questions"]),
                    duration_minutes=_minutes(row["started_at"], row["ended_at"]),
                )
                for row in session_rows
            ],
        )

    async def presence(self, period: PresencePeriod) -> PresenceSeries:
        """Distinct users active in each slot: the overview's "connected users" chart (admin excluded)."""
        step, count = _PRESENCE_SLOTS[period]
        now = _now()
        last = now.replace(minute=0, second=0, microsecond=0)
        if step == timedelta(days=1):
            last = last.replace(hour=0)
        first = last - step * (count - 1)
        rows = await UserActivity.raw(
            'SELECT g.slot AS at, COUNT(DISTINCT a."user") AS users '
            "FROM generate_series({}::timestamptz, {}::timestamptz, {}::interval) AS g(slot) "
            'LEFT JOIN (user_activity a JOIN users u ON u.id = a."user" AND ' + _USERS_ONLY + ") "
            "ON a.occurred_at >= g.slot AND a.occurred_at < g.slot + {}::interval "
            "GROUP BY g.slot ORDER BY g.slot",
            first,
            last,
            step,
            step,
        )
        points = [PresencePoint(at=row["at"], users=int(row["users"])) for row in rows]
        return PresenceSeries(period=period, points=points)

    async def analytics(self, days: int) -> AdminAnalytics:
        days = validate_admin_days(days)
        now = _now()
        start = _period_start(days, now=now)
        summary_rows = await UsageEvent.raw(
            "SELECT COUNT(*) AS requests, "
            "COUNT(*) FILTER (WHERE http_status >= 400) AS errors, "
            "COUNT(*) FILTER (WHERE http_status < 400) AS successes, "
            "AVG(latency_ms) AS average_latency_ms, "
            "percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95_latency_ms, "
            "COALESCE(SUM(cost_usd), 0) AS total_cost_usd "
            "FROM usage_events WHERE created_at >= {}",
            start,
        )
        day_rows = await UsageEvent.raw(
            "SELECT created_at::date AS day, COUNT(*) AS requests, "
            "COUNT(*) FILTER (WHERE http_status >= 400) AS errors, "
            "COALESCE(SUM(cost_usd), 0) AS cost_usd, AVG(latency_ms) AS average_latency_ms "
            "FROM usage_events WHERE created_at >= {} GROUP BY created_at::date ORDER BY day",
            start,
        )
        model_rows = await UsageEvent.raw(
            "SELECT COALESCE(model, 'unknown') AS model, COUNT(*) AS requests, "
            "COALESCE(SUM(cost_usd), 0) AS cost_usd, AVG(latency_ms) AS average_latency_ms "
            "FROM usage_events WHERE created_at >= {} GROUP BY COALESCE(model, 'unknown') "
            "ORDER BY requests DESC, model",
            start,
        )
        summary = summary_rows[0]
        requests = int(summary["requests"])
        daily = {row["day"]: row for row in day_rows}
        dates = [now.date() - timedelta(days=days - index - 1) for index in range(days)]
        return AdminAnalytics(
            period_days=days,
            requests=requests,
            success_rate=(int(summary["successes"]) / requests) if requests else 0.0,
            average_latency_ms=(
                float(summary["average_latency_ms"]) if summary["average_latency_ms"] is not None else None
            ),
            p95_latency_ms=float(summary["p95_latency_ms"]) if summary["p95_latency_ms"] is not None else None,
            total_cost_usd=summary["total_cost_usd"],
            by_day=[
                AnalyticsDay.model_validate({
                    "date": day,
                    "requests": int(daily[day]["requests"]) if day in daily else 0,
                    "errors": int(daily[day]["errors"]) if day in daily else 0,
                    "cost_usd": daily[day]["cost_usd"] if day in daily else 0,
                    "average_latency_ms": (
                        float(daily[day]["average_latency_ms"])
                        if day in daily and daily[day]["average_latency_ms"] is not None
                        else None
                    ),
                })
                for day in dates
            ],
            by_model=[
                AnalyticsModel.model_validate({
                    "model": row["model"],
                    "requests": row["requests"],
                    "cost_usd": row["cost_usd"],
                    "average_latency_ms": (
                        float(row["average_latency_ms"]) if row["average_latency_ms"] is not None else None
                    ),
                })
                for row in model_rows
            ],
        )

    async def list_audit(self, limit: int, offset: int, target: UUID | None = None) -> AuditPage:
        count = AuditLog.count()
        if target:
            count = count.where(AuditLog.target_id == str(target))
        return AuditPage(
            items=await _audit_rows(limit, offset, target),
            total=await count.run(),
            limit=limit,
            offset=offset,
        )

    async def get_settings(self) -> SettingsResponse:
        await current_settings()
        row = await AppSettings.objects().where(AppSettings.id == SINGLETON_ID).first()
        if row is None:
            raise RuntimeError("Global settings row is missing after initialization")
        return SettingsResponse(
            registration_mode=cast(RegistrationMode, row.registration_mode),
            default_daily_quota=row.default_daily_quota,
            monthly_budget_usd=float(row.monthly_budget_usd),
            conversation_retention_days=row.conversation_retention_days,
            updated_at=row.updated_at,
            updated_by=row.updated_by,
        )

    async def update_settings(self, actor: User, data: SettingsPatch) -> SettingsResponse:
        column_map = {
            "registration_mode": AppSettings.registration_mode,
            "default_daily_quota": AppSettings.default_daily_quota,
            "monthly_budget_usd": AppSettings.monthly_budget_usd,
            "conversation_retention_days": AppSettings.conversation_retention_days,
        }
        await self.get_settings()
        async with AppSettings._meta.db.transaction():
            await AppSettings.insert(AppSettings(id=SINGLETON_ID)).on_conflict(action="DO NOTHING").run()
            await AppSettings.raw("SELECT id FROM app_settings WHERE id = {} FOR UPDATE", SINGLETON_ID)
            current = await AppSettings.objects().where(AppSettings.id == SINGLETON_ID).first()
            if current is None:
                raise RuntimeError("Global settings row is missing after initialization")
            changed_fields = sorted(
                name for name in data.model_fields_set if getattr(data, name) != getattr(current, name)
            )
            changes = {column_map[name]: getattr(data, name) for name in changed_fields}
            if changes:
                await AppSettings.update(
                    {**changes, AppSettings.updated_by: actor.id, AppSettings.updated_at: _now()}
                ).where(AppSettings.id == SINGLETON_ID).run()
                await audit.record(
                    actor_id=actor.id,
                    action="settings.update",
                    target_type="settings",
                    target_id=str(SINGLETON_ID),
                    details={"fields": changed_fields},
                )
        return await self.get_settings()


class AccessRequestService:
    """Admin decisions on access requests (MODELISATION § 4.5), through AuthService.transition."""

    def __init__(self, auth: AuthService, mailer: Mailer) -> None:
        self._auth = auth
        self._mailer = mailer

    async def pending(self) -> list[User]:
        return (
            await User.objects()
            .where(User.status == AccountStatus.PENDING_REVIEW.value)
            .order_by(User.created_at)
            .run()
        )

    async def approve(self, admin: User, user_id: UUID) -> User:
        user = await self._get(user_id)
        user = await self._auth.transition(
            user,
            AccountStatus.PENDING_ACTIVATION,
            actor_id=admin.id,
            by_admin=True,
            changes={User.approved_at: datetime.now(UTC), User.approved_by: admin.id},
        )
        # The account opens when the applicant clicks the link of this e-mail.
        await self._auth.send_activation(user)
        return user

    async def reject(self, admin: User, user_id: UUID, reason: str) -> User:
        user = await self._get(user_id)
        user = await self._auth.transition(
            user,
            AccountStatus.REJECTED,
            actor_id=admin.id,
            by_admin=True,
            changes={User.rejection_reason: reason or None},
            # The reason goes to the applicant by e-mail; the journal only records that one was given.
            details={"with_reason": bool(reason)},
        )
        await self._mailer.send(user.email, emails.rejected_email(reason or None))
        return user

    async def _get(self, user_id: UUID) -> User:
        user = await User.objects().where(User.id == user_id).first()
        if user is None:
            raise UserNotFoundError(str(user_id))
        return user
