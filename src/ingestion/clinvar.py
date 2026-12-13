"""Adresse de l'archive mensuelle ClinVar d'une date logique (archive immuable, rejouable)."""
from __future__ import annotations

from ingestion.config import LOGICAL_DATE_PATTERN

# Archive mensuelle immuable : un rejeu relit exactement le fichier d'origine.
CLINVAR_ARCHIVE_URL_TEMPLATE = (
    "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/archive/"
    "variant_summary_{version}.txt.gz"
)


def archive_version_for(logical_date: str) -> str:
    """Renvoie la version d'archive ClinVar (`YYYY-MM`) d'une date logique `YYYY-MM-DD`."""
    if not LOGICAL_DATE_PATTERN.match(logical_date or ""):
        raise ValueError(
            f"date logique invalide : {logical_date!r} — format attendu YYYY-MM-DD"
        )
    return logical_date[:7]


def archive_url_for(logical_date: str) -> str:
    """Renvoie l'URL de l'archive ClinVar du mois de la date logique."""
    return CLINVAR_ARCHIVE_URL_TEMPLATE.format(version=archive_version_for(logical_date))

