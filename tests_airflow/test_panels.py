import importlib

from dags import dag_genomic_pipeline
from dags.common.panels import PANEL_SOURCES, PANELS, SHARED_SOURCES
from ingestion.config import BREAST_CANCER_GENES, PANEL_GENES, SICKLE_CELL_GENES


def test_panels_reuse_the_tested_gene_lists_without_duplicating_them():
    """La liste de gènes a une seule source de vérité, déjà couverte par test_config.py."""
    assert PANELS["brca"] == BREAST_CANCER_GENES
    assert PANELS["sickle"] == SICKLE_CELL_GENES


def test_panels_cover_every_gene_of_the_project():
    covered = {gene for genes in PANELS.values() for gene in genes}
    assert len(covered) == 18


def test_sources_are_split_between_shared_and_panel_without_overlap():
    """Une source partagée convertie aussi par panel serait traitée deux fois ;
    une source oubliée ne serait jamais convertie."""
    assert set(SHARED_SOURCES) == {"clinvar", "hpo"}
    assert set(PANEL_SOURCES) == {"ncbi_gene", "refseq", "medgen", "hpo_terms"}
    assert not set(SHARED_SOURCES) & set(PANEL_SOURCES)


def test_the_pipeline_module_exposes_one_dag_per_configured_panel():
    """Airflow découvre les DAG dans les globales du module : chaque panel doit y avoir le sien, sous son id habituel."""
    for panel in PANELS:
        dag = getattr(dag_genomic_pipeline, f"dag_genomic_pipeline_{panel}")
        assert dag.dag_id == f"dag_genomic_pipeline_{panel}"


def test_a_panel_added_to_the_configuration_gets_its_dag_without_code_change(monkeypatch):
    monkeypatch.setitem(PANEL_GENES, "cftr", ["CFTR"])
    try:
        module = importlib.reload(dag_genomic_pipeline)
        dag = module.dag_genomic_pipeline_cftr
        assert dag.dag_id == "dag_genomic_pipeline_cftr"
        assert "bronze_to_silver" in dag.task_ids
    finally:
        monkeypatch.undo()
        importlib.reload(dag_genomic_pipeline)
        # `reload` réexécute le module sans effacer les anciennes globales.
        if hasattr(dag_genomic_pipeline, "dag_genomic_pipeline_cftr"):
            delattr(dag_genomic_pipeline, "dag_genomic_pipeline_cftr")
