"""Migration unique du lac au Silver typé : `clinvar_variant` et `clinsig_simple` des deux tables Gold qui le reprennent.

Rejouable sans effet (une table déjà typée n'est pas réécrite) ; réversible 30 jours par l'historique Delta
(`DeltaTable.restore`, voir reference/procedure_reprise.md). À lancer une fois, dans le scheduler, hors de tout run :
  python scripts/migrer_types_silver.py --essai   # liste les tables à migrer, n'écrit rien
  python scripts/migrer_types_silver.py
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import polars as pl

from ingestion.storage import storage_options
from transformations.bronze_to_silver import type_clinvar_columns
from transformations.silver_io import silver_table_uri
from transformations.silver_to_gold_analytique import gold_table_uri

# Tables Gold qui recopient `clinsigsimple` : leur écriture par panel refuserait sinon le nouveau type.
GOLD_TABLES_WITH_CLINSIG = ("fact_variant", "dim_clinical_significance")


def _overwrite_schema(df: pl.DataFrame, uri: str) -> None:
    """Réécrit toute la table avec son nouveau schéma, en une version Delta (l'ancienne reste restaurable)."""
    df.write_delta(
        uri,
        mode="overwrite",
        storage_options=storage_options(uri),
        delta_write_options={"partition_by": ["panel"], "schema_mode": "overwrite"},
    )


def _migrate(uri: str, convert, dry_run: bool) -> bool:
    """Convertit une table entière (tous panels) ; renvoie vrai si son schéma change."""
    df = pl.read_delta(uri, storage_options=storage_options(uri))
    typed = convert(df)
    if typed.schema == df.schema:
        return False
    if not dry_run:
        _overwrite_schema(typed, uri)
    return True


def migrate_lake(lake_uri: str | None = None, dry_run: bool = False) -> dict[str, bool]:
    """Migre les tables concernées et renvoie, par table, si elle était à migrer."""
    report = {
        "silver/clinvar_variant": _migrate(
            silver_table_uri("clinvar_variant", lake_uri), type_clinvar_columns, dry_run
        )
    }
    for table in GOLD_TABLES_WITH_CLINSIG:
        # Cast strict : une valeur non entière arrête la migration au lieu de devenir nulle.
        report[f"gold/analytique/{table}"] = _migrate(
            gold_table_uri(table, lake_uri),
            lambda df: df.with_columns(pl.col("clinsig_simple").cast(pl.Int64)),
            dry_run,
        )
    return report


def main() -> int:
    """Affiche, par table, si elle a été (ou serait) migrée."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--essai", action="store_true", help="liste les tables à migrer sans rien écrire")
    args = parser.parse_args()
    action = "à migrer" if args.essai else "migrée"
    for table, changed in migrate_lake(dry_run=args.essai).items():
        print(f"   {action if changed else 'déjà typée':10}  {table}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
