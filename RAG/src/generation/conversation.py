"""Messages de conversation (salutation, remerciement, questions sur Genomica) : reconnus sans LLM, avant la recherche."""
from __future__ import annotations

import re
from typing import Literal

from RAG.src.generation.scope import normalize
from RAG.src.retrieval.identifiers import extract_identifiers

Topic = Literal["greeting", "thanks", "about", "sources", "author"]

_PUNCTUATION = re.compile(r"[?!.,;:¿¡«»\"()]+")
# Ce qui désigne l'outil lui-même : une question sur les sources « de ClinVar » ne parle pas de Genomica.
_TOOL = r"(?:genomica|\btu\b|\btes\b|\bvous\b|\bvos\b|\btoi\b|\byou\b|\byour\b|outil|tool|\bapp|chatbot|assistant|s'appuie|relies)"
_GREETING = r"^(?:bonjour|bonsoir|salut|coucou|hello|hi|hey|good (?:morning|afternoon|evening))(?: genomica)?$"
_THANKS = r"^(?:merci(?: beaucoup| bien)?|thanks?(?: you)?(?: very much| a lot)?|thx)(?: genomica)?$"
# Examinées dans cet ordre : « qui a développé Genomica » ne doit pas tomber dans la présentation générale.
_TOPICS: tuple[tuple[Topic, re.Pattern[str]], ...] = (
    ("greeting", re.compile(_GREETING)),
    ("thanks", re.compile(_THANKS)),
    ("author", re.compile(r"\b(?:qui|who)\b.*\b(?:developpe|cree|concu|realise|fait|built|made|created|developed|"
                          r"designed)\b.*" + _TOOL)),
    ("sources", re.compile(r"(?=.*" + _TOOL + r").*\b(?:sources?|bases? de donnees|databases?)\b")),
    ("about", re.compile(r"(?:^|\b)(?:c'est quoi|qu'est-ce que|what is|what's|a quoi sert|sert a quoi|presente|explique|"
                         r"explain)\b.*genomica|genomica\b.*\b(?:sert a quoi|fait quoi|does)\b|"
                         r"^(?:que|qu')\s*(?:sais|peux)[- ]tu faire$|^what can you do$|^qui es[- ]tu$|"
                         r"^who are you$|^a quoi sers[- ]tu$|^presente[- ]toi$|^(?:aide|help)$")),
)


# Salutation et remerciement doivent être le message entier ; les autres sujets tolèrent un « bonjour » en tête.
_WHOLE_MESSAGE: frozenset[Topic] = frozenset({"greeting", "thanks"})
_OPENING_GREETING = re.compile(r"^(?:bonjour|bonsoir|salut|hello|hi|hey) (?=\S)")


def detect_conversation(message: str) -> Topic | None:
    """Renvoie le sujet d'un message de conversation, ou None dès qu'il nomme un gène ou un variant."""
    ids = extract_identifiers(message)
    if ids.genes or ids.has_variant_identifier or ids.out_of_panel:
        return None
    whole = " ".join(_PUNCTUATION.sub(" ", normalize(message)).split())
    without_greeting = _OPENING_GREETING.sub("", whole)
    for topic, pattern in _TOPICS:
        if pattern.search(whole if topic in _WHOLE_MESSAGE else without_greeting):
            return topic
    return None
