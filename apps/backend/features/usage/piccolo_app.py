from piccolo.conf.apps import AppConfig

from features.usage.tables import DailyUsage, UsageEvent, UserActivity

APP_CONFIG = AppConfig(
    app_name="usage",
    migrations_folder_path="features/usage/migrations",
    table_classes=[DailyUsage, UsageEvent, UserActivity],
    migration_dependencies=["features.auth.piccolo_app", "features.assistant.piccolo_app"],
)
