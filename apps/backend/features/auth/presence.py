"""Who is online: a session counts as online while it made a request in the last few minutes.

No live connection is needed: each authenticated request refreshes `users.last_seen_at`, at most once per
minute so a busy page does not write on every call, and signing out clears it.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from features.auth.tables import User

ONLINE_WINDOW = timedelta(minutes=5)
# Below the online window, so a user still active is never shown offline between two writes.
SEEN_REFRESH_INTERVAL = timedelta(minutes=1)


def online_since(now: datetime) -> datetime:
    """Oldest last_seen_at that still counts as online at `now`."""
    return now - ONLINE_WINDOW


def is_online(last_seen_at: datetime | None, now: datetime) -> bool:
    return last_seen_at is not None and last_seen_at >= online_since(now)


def needs_refresh(last_seen_at: datetime | None, now: datetime) -> bool:
    return last_seen_at is None or now - last_seen_at >= SEEN_REFRESH_INTERVAL


async def mark_seen(user: User, now: datetime | None = None) -> None:
    """Refresh the presence of a signed-in user; the WHERE clause keeps concurrent requests to one write."""
    now = now or datetime.now(UTC)
    if not needs_refresh(user.last_seen_at, now):
        return
    await User.update({User.last_seen_at: now}).where(
        (User.id == user.id)
        & (User.last_seen_at.is_null() | (User.last_seen_at <= now - SEEN_REFRESH_INTERVAL))
    ).run()


async def mark_signed_out(user_id: UUID) -> None:
    await User.update({User.last_seen_at: None}).where(User.id == user_id).run()
