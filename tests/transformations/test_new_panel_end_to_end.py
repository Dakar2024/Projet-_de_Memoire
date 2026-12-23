"""Généricité du pipeline : un panel absent du code traverse raw → bronze → silver → gold par la seule configuration."""
import gzip

import polars as pl
import pytest

from ingestion.config import PANEL_GENES
from tests.transformations.test_raw_to_bronze import _seed_raw_flat, _seed_raw_jsonl
from transformations.bronze_to_silver import bronze_to_silver
from transformations.quality_check_gold import quality_check_gold
from transformations.quality_check_silver import quality_check_silver
from transformations.raw_to_bronze import CLINVAR_COLUMNS, HPO_GENES_TO_PHENOTYPE_COLUMNS, raw_to_bronze
from transformations.silver_to_gold_analytique import gold_table_uri, silver_to_gold_analytique
from transformations.silver_to_gold_rag import documents_uri, silver_to_gold_rag

# Mucoviscidose : une maladie et un gène qu'aucune ligne du code ne nomme.
PANEL = "cftr"
GENE = "CFTR"
DATE = "2026-09-01"
CYSTIC_FIBROSIS_CUI = "C0010674"
SHARED_SOURCES = ["clinvar", "hpo"]
PANEL_SOURCES = ["ncbi_gene", "refseq", "medgen", "hpo_terms"]


def _tsv(columns: tuple[str, ...], rows: list[dict[str, str]]) -> bytes:
    """Fichier tabulé à l'en-tête réel de la source ; une colonne non renseignée vaut « - », comme chez ClinVar."""
    lines = ["\t".join(columns)] + ["\t".join(row.get(column, "-") for column in columns) for row in rows]
    return ("\n".join(lines) + "\n").encode()


def _clinvar_row(allele_id: str, gene: str, gene_id: str, name: str, significance: str, disease: str,
                 cui: str) -> dict[str, str]:
    return {
        "#AlleleID": allele_id, "Type": "Deletion", "Name": name, "GeneID": gene_id, "GeneSymbol": gene,
        "ClinicalSignificance": significance, "ClinSigSimple": "1", "LastEvaluated": "Aug 01, 2026",
        "RS# (dbSNP)": "-1", "PhenotypeIDS": f"MedGen:{cui}", "PhenotypeList": disease, "Origin": "germline",
        "Assembly": "GRCh38", "Chromosome": "7", "Start": "117559590", "Stop": "117559592",
        "ReviewStatus": "criteria provided, single submitter", "NumberSubmitters": "1", "TestedInGTR": "N",
        "VariationID": f"9{allele_id}", "PositionVCF": "117559590",
    }


@pytest.fixture
def lake(tmp_path, monkeypatch):
    """Lac local où seules les partitions raw du nouveau panel existent ; le panel n'est déclaré que dans la configuration."""
    monkeypatch.setitem(PANEL_GENES, PANEL, [GENE])
    lake = f"file://{tmp_path}/lake"
    clinvar = _tsv(CLINVAR_COLUMNS, [
        _clinvar_row("100001", GENE, "1080", "NM_000492.4(CFTR):c.1521_1523del (p.Phe508del)", "Pathogenic",
                     "Cystic fibrosis", CYSTIC_FIBROSIS_CUI),
        # Variant d'un autre gène dans l'archive partagée : le filtre au panel doit l'écarter.
        _clinvar_row("100002", "BRCA1", "672", "NM_007294.4(BRCA1):c.116G>A (p.Cys39Tyr)", "Pathogenic",
                     "Breast neoplasm", "C1458155"),
    ])
    _seed_raw_flat(lake, "clinvar", DATE, "variant_summary.txt.gz", gzip.compress(clinvar), source_version="2026-09")
    hpo = _tsv(HPO_GENES_TO_PHENOTYPE_COLUMNS, [{
        "ncbi_gene_id": "1080", "gene_symbol": GENE, "hpo_id": "HP:0006528", "hpo_name": "Chronic lung disease",
        "disease_id": "OMIM:219700",
    }])
    _seed_raw_flat(lake, "hpo", DATE, "genes_to_phenotype.txt", hpo, source_version="v2026-09-01")
    _seed_raw_jsonl(lake, "ncbi_gene", DATE, "gene_summaries.jsonl.gz", [{
        "gene_symbol": GENE,
        "esummary": {"name": GENE, "description": "CF transmembrane conductance regulator", "maplocation": "7q31.2"},
    }], source_version=DATE, panel=PANEL)
    _seed_raw_jsonl(lake, "refseq", DATE, "transcripts.jsonl.gz", [{
        "gene_symbol": GENE, "transcripts": [{"accessionversion": "NM_000492.4", "slen": 6070}],
    }], source_version=DATE, panel=PANEL)
    _seed_raw_jsonl(lake, "medgen", DATE, "concepts.jsonl.gz", [{
        "cui": CYSTIC_FIBROSIS_CUI,
        "esummary": {
            "conceptid": CYSTIC_FIBROSIS_CUI,
            "conceptmeta": "<ModesOfInheritance><ModeOfInheritance><Name>Autosomal recessive inheritance</Name>"
                           "</ModeOfInheritance></ModesOfInheritance><OMIM><MIM>219700</MIM></OMIM>",
        },
    }], source_version=DATE, panel=PANEL)
    _seed_raw_jsonl(lake, "hpo_terms", DATE, "hpo_terms.jsonl.gz", [{
        "gene_symbol": GENE, "hpo_id": "HP:0006528", "hpo_name": "Chronic lung disease",
        "details": {"definition": "A persistent disease of the lung."},
    }], source_version=DATE, panel=PANEL)
    return lake


def _run_panel(lake: str) -> None:
    """Enchaîne les étapes de l'acquisition puis du DAG de panel, dans l'ordre du DAG, sans Airflow."""
    raw_to_bronze(DATE, SHARED_SOURCES, lake_uri=lake)
    raw_to_bronze(DATE, PANEL_SOURCES, panel=PANEL, lake_uri=lake)
    bronze_to_silver(DATE, PANEL, lake_uri=lake)
    quality_check_silver(DATE, PANEL, lake_uri=lake)
    silver_to_gold_rag(DATE, PANEL, lake_uri=lake)
    silver_to_gold_analytique(DATE, PANEL, lake_uri=lake)
    quality_check_gold(DATE, PANEL, lake_uri=lake)


def test_a_panel_declared_only_in_the_configuration_passes_every_quality_check(lake):
    _run_panel(lake)   # ne lève pas : les contrôles Silver et Gold acceptent le nouveau panel


def test_the_new_panel_produces_rag_documents_for_its_gene_and_variant_only(lake):
    _run_panel(lake)

    docs = pl.read_delta(documents_uri(lake))
    assert set(docs["panel"].to_list()) == {PANEL}
    assert f"gene:{GENE}" in docs["doc_id"].to_list()
    variant_texts = docs.filter(pl.col("doc_type") == "variant")["text"].to_list()
    assert len(variant_texts) == 1
    assert "c.1521_1523del" in variant_texts[0]
    assert "Cystic fibrosis" in variant_texts[0]
    assert all("BRCA1" not in text for text in docs["text"].to_list())


def test_the_new_panel_feeds_the_analytical_gold(lake):
    _run_panel(lake)

    fact = pl.read_delta(gold_table_uri("fact_variant", lake))
    assert fact.height == 1
    assert set(fact["panel"].to_list()) == {PANEL}


def test_replaying_the_new_panel_is_idempotent(lake):
    _run_panel(lake)
    first = pl.read_delta(documents_uri(lake)).sort("doc_id")

    _run_panel(lake)

    assert pl.read_delta(documents_uri(lake)).sort("doc_id").equals(first)
