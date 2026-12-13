"""Data migration: the profile step before review is gone (decision of 2026-12-07).

Accounts that had confirmed their address but not filled the profile go straight to review:
name, profession and institution are now completed from the profile, after approval.
"""

from piccolo.apps.migrations.auto.migration_manager import MigrationManager
from piccolo.table import Table

ID = "2026-12-07T04:30:00:000000"
VERSION = "1.38.0"
DESCRIPTION = "Move onboarding accounts to review"


class User(Table, tablename="users"):
    """Bare table class, only to run raw SQL on it."""


async def forwards():
    manager = MigrationManager(migration_id=ID, app_name="auth", description=DESCRIPTION)

    async def onboarding_to_review() -> None:
        await User.raw("UPDATE users SET status = 'pending_review' WHERE status = 'onboarding'")

    manager.add_raw(onboarding_to_review)
    return manager
