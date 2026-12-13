"""Schémas de l'API : question de 1 à 1 000 caractères, langue de l'interface facultative, tout champ inconnu refusé."""
from __future__ import annotations

from typing import Annotated, Literal

import msgspec


class QuestionIn(msgspec.Struct, forbid_unknown_fields=True):
    """Corps de POST /v1/questions."""
    question: Annotated[str, msgspec.Meta(min_length=1, max_length=1000)]
    trace: bool = False
    # Langue de l'interface : sert seulement quand celle de la question ne se dégage pas.
    lang: Literal["fr", "en"] | None = None
    # Question précédente de la conversation : départage seulement la langue d'une question indécise.
    previous_question: Annotated[str, msgspec.Meta(min_length=1, max_length=1000)] | None = None
