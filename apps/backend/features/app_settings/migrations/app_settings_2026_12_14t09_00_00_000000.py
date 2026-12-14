"""Data migration: every account is reviewed by an admin (decision of 2026-12-13).

The open-domains mode, which activated listed institutions at once, is gone. `allowed_email_domains`
stays in the table, unread, so the previous release still runs on a rollback; a later migration drops it.
"""

from piccolo.apps.migrations.auto.migration_manager import MigrationManager
from piccolo.table import Table

ID = "2026-12-14T09:00:00:000000"
VERSION = "1.38.0"
DESCRIPTION = "Every account goes through admin review"


class AppSettings(Table, tablename="app_settings"):
    """Bare table class, only to run raw SQL on it."""


async def forwards():
    manager = MigrationManager(migration_id=ID, app_name="app_settings", description=DESCRIPTION)

    async def review_every_account() -> None:
        await AppSettings.raw(
            "UPDATE app_settings SET registration_mode = 'admin_review' WHERE registration_mode = 'open_domains'"
        )

    manager.add_raw(review_every_account)
    return manager
