"""Finer professions (decision of 2026-12-13): the three merged choices of the old list are split."""

from piccolo.apps.migrations.auto.migration_manager import MigrationManager
from piccolo.table import Table

ID = "2026-12-14T10:00:00:000000"
VERSION = "1.38.0"
DESCRIPTION = "Professions: split student/teacher, intern/technician, oncology/hematology/pediatrics"

# Which half of a merged choice a person belongs to cannot be guessed: they move to "other" and fix it in the profile.
_MERGED = ("student_teacher", "lab_intern_technician", "oncology_hematology_pediatrics")
# Rollback: each new value goes back to the merged choice that contained it, so the previous code still validates.
_SPLIT_BACK = {
    "student": "student_teacher",
    "teacher": "student_teacher",
    "intern": "lab_intern_technician",
    "lab_technician": "lab_intern_technician",
    "oncologist": "oncology_hematology_pediatrics",
    "hematologist": "oncology_hematology_pediatrics",
    "pediatrician": "oncology_hematology_pediatrics",
}


class User(Table, tablename="users"):
    """Bare table class, only to run raw SQL on it."""


async def forwards():
    manager = MigrationManager(migration_id=ID, app_name="auth", description=DESCRIPTION)

    async def split() -> None:
        for merged in _MERGED:
            await User.raw("UPDATE users SET profession = 'other' WHERE profession = {}", merged)

    async def merge_back() -> None:
        for new, merged in _SPLIT_BACK.items():
            await User.raw("UPDATE users SET profession = {} WHERE profession = {}", merged, new)

    manager.add_raw(split)
    manager.add_raw_backwards(merge_back)
    return manager
