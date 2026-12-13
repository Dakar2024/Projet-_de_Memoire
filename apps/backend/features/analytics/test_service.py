import dataclasses

import polars as pl
import pytest

from core.exceptions import NotFoundError
from features.analytics import service
from features.analytics.lake import GoldSnapshot
from features.analytics.testing import ARCHIVE


def test_reclassifications_are_grouped_by_month_and_classified(snapshot: GoldSnapshot):
    result = service.reclassifications(snapshot, None)
    assert result.available_from_next_archive is False
    assert [(item.month, item.gene, item.count) for item in result.by_month] == [
        ("2026-11", "BRCA1", 1), ("2026-11", "HBB", 1),
    ]
    latest = result.latest[0]
    assert (latest.variant_id, latest.from_class, latest.to) == (6, "B", "LB")
    assert latest.model_dump(by_alias=True)["from"] == "B"


def test_without_reclassification_the_screen_waits_for_the_next_archive(snapshot: GoldSnapshot):
    result = service.reclassifications(snapshot, "breast_cancer")
    assert result.available_from_next_archive is False
    empty = GoldSnapshot(**{**snapshot.__dict__, "reclassifications": snapshot.reclassifications.clear()})
    assert service.reclassifications(empty, None).available_from_next_archive is True


def test_a_gene_page_joins_diseases_and_phenotypes(snapshot: GoldSnapshot):
    detail = service.gene_detail(snapshot, " brca1 ")
    assert detail is not None
    assert (detail.symbol, detail.panel, detail.name, detail.location) == (
        "BRCA1", "breast_cancer", "BRCA1 DNA repair associated", "17q21.31",
    )
    assert detail.diseases[0].omim_id == "604370" and detail.diseases[0].variant_count == 2
    assert [phenotype.name for phenotype in detail.phenotypes] == ["Breast carcinoma", "Ovarian neoplasm"]


def test_a_gene_outside_the_panels_has_no_page(snapshot: GoldSnapshot):
    assert service.gene_detail(snapshot, "EGFR") is None


def test_the_public_panel_summary(snapshot: GoldSnapshot):
    result = service.panels(snapshot)
    assert (result.archive, result.variant_count, result.disease_count, result.phenotype_count) == (ARCHIVE, 7, 3, 3)
    assert [(panel.id, panel.genes, panel.variant_count) for panel in result.panels] == [
        ("brca", ["BRCA1", "BRCA2"], 4), ("sickle", ["HBB", "G6PD"], 3),
    ]
    assert "variantCount" in result.model_dump(by_alias=True)


def test_only_the_loaded_archive_can_be_asked_for(snapshot: GoldSnapshot):
    service.check_archive(snapshot, None)
    service.check_archive(snapshot, ARCHIVE)
    with pytest.raises(NotFoundError):
        service.check_archive(snapshot, "2026-10")


def test_a_relabelling_inside_one_class_is_not_a_reclassification(snapshot: GoldSnapshot):
    """Seen in the 2026-12 archive: CDH1 « B → B » listed among the latest reclassifications."""
    relabel = pl.DataFrame({
        "alleleid": ["9"], "gene_symbol": ["BRCA1"], "significance_from": ["Benign"],
        "significance_to": ["Benign/Likely benign"], "review_status_to": ["criteria provided, single submitter"],
        "changed_on": ["2026-11-03"], "panel": ["brca"],
    })
    reclassifications = pl.concat([snapshot.reclassifications, relabel], how="diagonal_relaxed")
    relabelled = GoldSnapshot(**{**snapshot.__dict__, "reclassifications": reclassifications})
    result = service.reclassifications(relabelled, None)
    assert all(item.from_class != item.to for item in result.latest)
    assert sum(item.count for item in result.by_month) == 2


def test_only_relabellings_still_mean_an_archive_was_compared(snapshot: GoldSnapshot):
    same = snapshot.reclassifications.with_columns(pl.col("significance_to").alias("significance_from"))
    result = service.reclassifications(GoldSnapshot(**{**snapshot.__dict__, "reclassifications": same}), None)
    assert (result.available_from_next_archive, result.latest, result.by_month) == (False, [], [])


def test_the_explorer_cells_add_up_to_every_variant(snapshot: GoldSnapshot):
    result = service.explorer(snapshot)
    assert result.archive == ARCHIVE
    assert sum(cell[4] for cell in result.cells) == 7
    assert ("BRCA1", "P", 3, "single nucleotide variant", 1) in result.cells
    # "-" has no rating: its stars stay None instead of being counted as 0.
    assert ("BRCA1", "VUS", None, "single nucleotide variant", 1) in result.cells
    genes = [(gene.symbol, gene.panel) for gene in result.genes]
    assert genes[:2] == [("BRCA1", "breast_cancer"), ("BRCA2", "breast_cancer")]


def test_the_explorer_links_diseases_to_the_class_of_their_variants(snapshot: GoldSnapshot):
    result = service.explorer(snapshot)
    # Alleles 1 and 2 are both P for this disease; the row without MedGen CUI is dropped by the snapshot.
    assert ("BRCA1", "P", "C0677776", 2) in result.disease_cells
    assert ("BRCA2", "conflicting", "C0677776", 1) in result.disease_cells
    assert result.diseases[0].medgen_cui == "C0677776"
    assert {disease.medgen_cui for disease in result.diseases} == {"C0677776", "C0346153", "C0002895"}


def test_a_disease_without_a_name_is_shown_by_its_medgen_identifier(snapshot: GoldSnapshot):
    unnamed = snapshot.variant_diseases.with_columns(
        pl.when(pl.col("medgen_cui") == "C0002895").then(None).otherwise(pl.col("disease_name")).alias("disease_name")
    )
    result = service.explorer(dataclasses.replace(snapshot, variant_diseases=unnamed))
    assert {disease.medgen_cui: disease.name for disease in result.diseases}["C0002895"] == "C0002895"


def test_a_gene_page_shows_an_unnamed_disease_by_its_medgen_identifier(snapshot: GoldSnapshot):
    unnamed = snapshot.variant_diseases.with_columns(
        pl.when(pl.col("medgen_cui") == "C0002895").then(None).otherwise(pl.col("disease_name")).alias("disease_name")
    )
    detail = service.gene_detail(dataclasses.replace(snapshot, variant_diseases=unnamed), "HBB")
    assert detail is not None
    assert "C0002895" in [disease.name for disease in detail.diseases]
