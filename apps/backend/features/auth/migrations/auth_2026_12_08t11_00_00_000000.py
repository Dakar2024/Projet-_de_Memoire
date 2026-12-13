"""Data migration: the request reaches the admin at once (decision of 2026-12-08).

The e-mail check moves after the approval (activation link). Accounts still waiting to confirm their
address are requests like the others: they go to review.
"""

from piccolo.apps.migrations.auto.migration_manager import MigrationManager
from piccolo.table import Table

ID = "2026-12-08T11:00:00:000000"
VERSION = "1.38.0"
DESCRIPTION = "Requests go straight to review; activation after approval"


class User(Table, tablename="users"):
    """Bare table class, only to run raw SQL on it."""


async def forwards():
    manager = MigrationManager(migration_id=ID, app_name="auth", description=DESCRIPTION)

    async def requests_to_review() -> None:
        await User.raw("UPDATE users SET status = 'pending_review' WHERE status = 'pending_email'")
        await User.raw("ALTER TABLE users ALTER COLUMN status SET DEFAULT 'pending_review'")

    manager.add_raw(requests_to_review)
    return manager
