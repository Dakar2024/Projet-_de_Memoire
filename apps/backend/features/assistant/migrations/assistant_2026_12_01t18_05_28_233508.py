from piccolo.apps.migrations.auto.migration_manager import MigrationManager
from piccolo.columns.column_types import Varchar
from piccolo.columns.indexes import IndexMethod

ID = "2026-12-01T18:05:28:233508"
VERSION = "1.38.0"
DESCRIPTION = "add refseq_url to message sources"


async def forwards():
    manager = MigrationManager(
        migration_id=ID, app_name="assistant", description=DESCRIPTION
    )

    manager.add_column(
        table_class_name="MessageSource",
        tablename="message_sources",
        column_name="refseq_url",
        db_column_name="refseq_url",
        column_class_name="Varchar",
        column_class=Varchar,
        params={
            "length": 500,
            "default": None,
            "null": True,
            "primary_key": False,
            "unique": False,
            "index": False,
            "index_method": IndexMethod.btree,
            "choices": None,
            "db_column_name": None,
            "secret": False,
        },
        schema=None,
    )

    return manager
