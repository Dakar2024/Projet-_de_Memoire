"""Dimension maladie commune aux deux cibles Gold : une ligne par CUI MedGen et par panel."""
from __future__ import annotations

import polars as pl


def disease_dimension(variant_disease: pl.DataFrame, inheritance: pl.DataFrame, concepts: pl.DataFrame) -> pl.DataFrame:
    """Une ligne par (CUI, panel) : nom, identifiants, modes de transmission et résumé MedGen ; règle unique pour les deux Gold."""
    inheritance_by_cui = (
        inheritance.group_by("cui", "panel")
        # `drop_nulls()` : un mode nul laisserait une chaîne vide dans la liste.
        .agg(
            pl.col("mode_inheritance").drop_nulls().sort().str.join("; ")
            .alias("modes_inheritance")
        )
    )
    # Une ligne par CUI : le premier libellé non nul par ordre alphabétique, et les identifiants
    # réunis entre les seules lignes de ce libellé (jamais ceux d'une autre maladie). Agréger plutôt
    # que garder une ligne : entre lignes de même nom, le choix dépendait de l'ordre (défaut D-E3b-1).
    retained_name = pl.col("disease_name").min().over("medgen_cui", "panel")
    return (
        variant_disease.filter(pl.col("medgen_cui").is_not_null())
        .filter(pl.col("disease_name").eq_missing(retained_name))
        .group_by("medgen_cui", "panel")
        .agg(
            pl.col("disease_name").first(),
            *[pl.col(column).drop_nulls().min() for column in ("omim_id", "orpha_id", "mondo_id")],
        )
        .select("medgen_cui", "disease_name", "omim_id", "orpha_id", "mondo_id", "panel")
        .sort("medgen_cui", "panel")
        .join(inheritance_by_cui, left_on=["medgen_cui", "panel"], right_on=["cui", "panel"],
              how="left")
        .join(concepts.select("cui", "clinical_summary", "panel"),
              left_on=["medgen_cui", "panel"], right_on=["cui", "panel"], how="left")
    )
