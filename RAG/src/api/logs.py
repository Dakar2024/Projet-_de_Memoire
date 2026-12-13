"""Journal JSON de l'API : champs autorisés seulement, jamais la question, la réponse ni la clé."""
from __future__ import annotations

import json
import logging
import sys

LOGGER = logging.getLogger("rag.api")
# Nom du gestionnaire : le reconnaître évite d'en poser un second si l'application est recréée.
_HANDLER_NAME = "rag.api.stdout"
_ALLOWED = {"event", "request_id", "status", "http_status", "error", "timings_ms", "cost_usd", "model",
            "provider_name", "flags", "rejected", "scope_reason", "sources", "exception"}


def configure_logging() -> None:
    """Pose une seule fois le gestionnaire de `rag.api` sur la sortie standard."""
    LOGGER.setLevel(logging.INFO)
    if not any(h.get_name() == _HANDLER_NAME for h in LOGGER.handlers):
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter("%(message)s"))
        handler.set_name(_HANDLER_NAME)
        LOGGER.addHandler(handler)


def log_event(**fields) -> None:
    """Écrit un événement en JSON, limité aux champs autorisés."""
    LOGGER.info(json.dumps({k: v for k, v in fields.items() if k in _ALLOWED}, ensure_ascii=False, default=str))
