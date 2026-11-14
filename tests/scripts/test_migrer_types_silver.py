import datetime as dt

import polars as pl
from deltalake import DeltaTable

from scripts.migrer_types_silver import migrate_lake
from transformations.bronze_to_silver import _write_clinvar_variant, type_clinvar_columns


def _text_variants(alleleids: list[str], evaluated: str) -> pl.DataFrame:
    """Lignes `clinvar_variant` telles que le Silver les écrivait avant le typage : tout en texte."""
    n = len(alleleids)
    return pl.DataFrame({
        "alleleid": alleleids, "panel": ["brca"] * n, "clinicalsignificance": ["Benign"] * n,
        "reviewstatus": ["criteria provided"] * n, "lastevaluated": [evaluated] * n,
        "start": ["43045820"] * n, "testedingtr": ["N"] * n,
    })


def _seed_text_lake(lake: str) -> None:
    """Silver en texte avec un historique SCD2 (octobre puis novembre), et un Gold à `clinsig_simple` texte."""
    variant_uri = f"{lake}/silver/clinvar_variant"
    _write_clinvar_variant(_text_variants(["1", "2"], "Aug 01, 2026"), variant_uri, "brca", "2026-10-01")
    _write_clinvar_variant(_text_variants(["1", "2"], "-"), variant_uri, "brca", "2026-11-01")
    for table in ("fact_variant", "dim_clinical_significance"):
        pl.DataFrame({"clinsig_simple": ["1", "-1"], "panel": ["brca", "brca"]}).write_delta(
            f"{lake}/gold/analytique/{table}", delta_write_options={"partition_by": ["panel"]}
        )


def test_migrate_lake_types_clinvar_variant_and_keeps_its_history(tmp_path):
    lake = f"file://{tmp_path}/lake"
    _seed_text_lake(lake)
    before = pl.read_delta(f"{lake}/silver/clinvar_variant")

    migrate_lake(lake)

    after = pl.read_delta(f"{lake}/silver/clinvar_variant")
    assert after.schema["lastevaluated"] == pl.Date
    assert after.schema["start"] == pl.Int64
    assert after.schema["testedingtr"] == pl.Boolean
    key = ["alleleid", "valid_from", "valid_to", "is_current"]
    assert after.select(key).sort(key).equals(before.select(key).sort(key))
    old = after.filter(~pl.col("is_current") & (pl.col("alleleid") == "1"))
    assert old["lastevaluated"].to_list() == [dt.date(2026, 8, 1)]


def test_migrate_lake_types_clinsig_simple_in_the_gold(tmp_path):
    lake = f"file://{tmp_path}/lake"
    _seed_text_lake(lake)

    migrate_lake(lake)

    for table in ("fact_variant", "dim_clinical_significance"):
        gold = pl.read_delta(f"{lake}/gold/analytique/{table}")
        assert gold["clinsig_simple"].to_list() == [1, -1]


def test_migrate_lake_twice_writes_nothing_the_second_time(tmp_path):
    lake = f"file://{tmp_path}/lake"
    _seed_text_lake(lake)
    migrate_lake(lake)
    versions = {
        uri: DeltaTable(uri).version()
        for uri in (f"{lake}/silver/clinvar_variant", f"{lake}/gold/analytique/fact_variant")
    }

    report = migrate_lake(lake)

    assert set(report.values()) == {False}
    assert {uri: DeltaTable(uri).version() for uri in versions} == versions


def test_migrate_lake_dry_run_writes_nothing(tmp_path):
    lake = f"file://{tmp_path}/lake"
    _seed_text_lake(lake)
    version = DeltaTable(f"{lake}/silver/clinvar_variant").version()

    report = migrate_lake(lake, dry_run=True)

    assert report["silver/clinvar_variant"] is True
    assert DeltaTable(f"{lake}/silver/clinvar_variant").version() == version


def test_a_migrated_table_accepts_the_next_typed_monthly_merge(tmp_path):
    """Le vrai critère : après migration, la fusion SCD2 de décembre s'écrit sans conflit de schéma."""
    lake = f"file://{tmp_path}/lake"
    _seed_text_lake(lake)
    migrate_lake(lake)
    variant_uri = f"{lake}/silver/clinvar_variant"

    december = type_clinvar_columns(_text_variants(["1"], "Dec 01, 2026"))
    _write_clinvar_variant(december, variant_uri, "brca", "2026-12-01")

    current = pl.read_delta(variant_uri).filter(pl.col("is_current")).sort("alleleid")
    assert current.select("alleleid", "lastevaluated").rows() == [("1", dt.date(2026, 12, 1))]
