import polars as pl
import pytest

from core.exceptions import NotFoundError
from features.analytics import service
from features.analytics.lake import GoldSnapshot
from features.analytics.testing import ARCHIVE


def test_the_overview_counts_every_variant_by_class(snapshot: GoldSnapshot):
    result = service.overview(snapshot, None)
    assert result.archive == ARCHIVE
    assert result.total_variants == 7
    assert result.by_class.model_dump() == {"P": 2, "LP": 0, "VUS": 1, "LB": 1, "B": 1, "conflicting": 1, "other": 1}
    assert (result.gene_count, result.disease_count) == (4, 3)


def test_a_panel_filter_keeps_only_its_variants(snapshot: GoldSnapshot):
    result = service.overview(snapshot, "sickle_cell")
    assert result.panel == "sickle_cell"
    assert (result.total_variants, result.gene_count, result.disease_count) == (3, 2, 1)


def test_genes_are_sorted_by_variant_count_with_their_panel(snapshot: GoldSnapshot):
    items = service.genes(snapshot, None).items
    assert [(item.symbol, item.total) for item in items][:2] == [("BRCA1", 3), ("HBB", 2)]
    assert {item.symbol: item.panel for item in items}["G6PD"] == "sickle_cell"


def test_review_stars_list_every_level_and_skip_unrated_statuses(snapshot: GoldSnapshot):
    items = service.review_status(snapshot, None).items
    assert [(item.stars, item.count) for item in items] == [(0, 1), (1, 3), (2, 0), (3, 1), (4, 1)]


def test_chromosomes_come_in_genome_order(snapshot: GoldSnapshot):
    result = service.variant_types(snapshot, None)
    assert [item.chromosome for item in result.by_chromosome] == ["11", "13", "17", "X"]
    assert result.by_type[0].type == "single nucleotide variant" and result.by_type[0].count == 4


def test_diseases_count_distinct_variants_and_ignore_rows_without_medgen(snapshot: GoldSnapshot):
    items = service.diseases(snapshot, "breast_cancer").items
    assert [(item.medgen_cui, item.variant_count) for item in items] == [("C0677776", 3), ("C0346153", 1)]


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
