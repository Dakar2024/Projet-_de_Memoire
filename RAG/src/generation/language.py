"""Langue de la réponse : détectée par les mots-outils de la question, sans LLM ; français ou anglais seulement."""
from __future__ import annotations

import re
from typing import Literal

Language = Literal["fr", "en"]
LANGUAGES: tuple[Language, ...] = ("fr", "en")
DEFAULT_LANGUAGE: Language = "fr"

# Mots-outils propres à une seule des deux langues : « a », « on », « en », « variant(s) » ou « ClinVar » ne
# départagent rien et sont absents des deux listes.
_FRENCH = frozenset({
    "le", "la", "les", "des", "du", "de", "un", "une", "est", "sont", "quel", "quels", "quelle", "quelles",
    "que", "qui", "quoi", "dans", "pour", "sur", "avec", "et", "ou", "pas", "au", "aux", "ce", "cette", "ces",
    "il", "elle", "ils", "son", "sa", "ses", "leur", "leurs", "comment", "combien", "pourquoi", "associé",
    "associés", "associée", "associées", "maladie", "maladies", "gène", "gènes", "lié", "liés",
    # Vocabulaire ClinVar, souvent tapé sans accents : une question courte n'a parfois que lui.
    "pathogene", "benin", "statut", "revue", "soumis", "laboratoire", "laboratoires", "derniere", "quand",
})
_ENGLISH = frozenset({
    "the", "is", "are", "what", "which", "who", "of", "for", "with", "and", "or", "not", "in", "to", "does",
    "do", "how", "an", "this", "these", "that", "those", "its", "their", "why", "many", "associated", "disease",
    "diseases", "gene", "genes", "linked", "related", "any", "there", "known", "classified", "from", "by", "at",
    "as", "be", "was", "were", "has", "have", "can", "causing", "reported",
    # Vocabulaire ClinVar sans équivalent identique en français (« classification », « conditions » le sont).
    "pathogenic", "benign", "significance", "review", "status", "submitters", "submitted", "uncertain", "likely",
    "evaluated", "last", "when",
})
_WORDS = re.compile(r"[a-zà-ÿ]+(?:['’][a-zà-ÿ]+)?")
# Une lettre accentuée française vaut un indice de plus : elle n'apparaît pas dans une question anglaise.
_FRENCH_LETTERS = re.compile(r"[éèêëàâçùûôîï]")


def detect_language(question: str) -> Language | None:
    """Renvoie la langue de la question d'après ses mots-outils, ou None si elle ne se dégage pas."""
    words = _WORDS.findall(question.lower())
    french = sum(word in _FRENCH for word in words) + sum(bool(_FRENCH_LETTERS.search(word)) for word in words)
    english = sum(word in _ENGLISH for word in words)
    if french == english:
        return None
    return "fr" if french > english else "en"


def answer_language(question: str, interface: Language | None = None, *, previous: str | None = None) -> Language:
    """Choisit la langue : celle de la question, sinon de la question précédente, sinon de l'interface, sinon français."""
    from_previous = detect_language(previous) if previous else None
    return detect_language(question) or from_previous or interface or DEFAULT_LANGUAGE
