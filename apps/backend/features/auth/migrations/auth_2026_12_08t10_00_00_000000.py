"""Profile picture stored on the server (decision of 2026-12-08): a preset icon id or a re-encoded photo."""

from piccolo.apps.migrations.auto.migration_manager import MigrationManager
from piccolo.columns.column_types import Bytea, Varchar
from piccolo.columns.indexes import IndexMethod

ID = "2026-12-08T10:00:00:000000"
VERSION = "1.38.0"
DESCRIPTION = "Store the profile picture"

_COMMON = {
    "null": True,
    "primary_key": False,
    "unique": False,
    "index": False,
    "index_method": IndexMethod.btree,
    "choices": None,
    "db_column_name": None,
    "secret": False,
}


async def forwards():
    manager = MigrationManager(migration_id=ID, app_name="auth", description=DESCRIPTION)
    manager.add_column(
        table_class_name="User",
        tablename="users",
        column_name="avatar_preset",
        db_column_name="avatar_preset",
        column_class_name="Varchar",
        column_class=Varchar,
        params={**_COMMON, "length": 40, "default": None},
        schema=None,
    )
    manager.add_column(
        table_class_name="User",
        tablename="users",
        column_name="avatar_image",
        db_column_name="avatar_image",
        column_class_name="Bytea",
        column_class=Bytea,
        params={**_COMMON, "default": None},
        schema=None,
    )
    return manager
