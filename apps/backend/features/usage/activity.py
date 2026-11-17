from uuid import UUID

from features.usage.tables import UserActivity


async def record_activity(user_id: UUID, event_type: str) -> None:
    if event_type not in {"login", "logout", "question"}:
        raise ValueError(f"Unsupported activity event: {event_type}")
    await UserActivity(user=user_id, event_type=event_type).save().run()
