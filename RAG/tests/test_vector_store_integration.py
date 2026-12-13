"""Tests contre un vrai `rag-postgres`, exclus de la passe rapide (`-m integration`).
Procédure de lancement : RAG/README.md, « Tests d'intégration »."""

import os
from pathlib import Path

import numpy as np
import polars as pl
import psycopg
import pytest

from RAG.src.embeddings.canary import CANARY_PHRASES, Canary
from RAG.src.ingestion.indexer import index_documents
from RAG.src.ingestion.loader import DOCUMENT_COLUMNS
from RAG.src.utils.config import EmbeddingSettings, IndexSettings, RagConfig
from RAG.src.vectordb.vector_store import PgVectorStore
from RAG.tests.fakes import FakeEmbeddingClient, vector_for

pytestmark = pytest.mark.integration

INDEXER = os.environ.get("RAG_TEST_PG_CONNINFO", "")
READER = os.environ.get("RAG_TEST_PG_READER_CONNINFO", "")
PANEL = "test_integration"
MODEL = "modele-de-test"


def _row(doc_id: str, chunk: str) -> dict:
    return {
        "doc_id": doc_id, "chunk_id": chunk, "doc_type": "variant", "text": f"texte {doc_id}",
        "gene_symbol": "BRCA1", "clinical_significance": "Pathogenic", "review_status": "reviewed",
        "rs_dbsnp": None, "hgvs_c": "c.1A>G", "hgvs_p": None, "clinvar_variation_id": "1",
        "clinvar_url": "https://www.ncbi.nlm.nih.gov/clinvar/variation/1/",
        "refseq_url": "https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4",
        "source_version": "2026-09", "collected_at": "2026-09-01",
    }


def _vectors(n: int) -> np.ndarray:
    v = np.random.default_rng(0).normal(size=(n, 768)).astype(np.float32)
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def _clear_panel() -> None:
    """Supprime toutes les versions du panel de test ; son pointeur publié reste, les tests en partent."""
    with psycopg.connect(INDEXER) as conn:
        conn.execute("DELETE FROM rag_documents WHERE panel = %s", (PANEL,))


@pytest.fixture
def store():
    if not INDEXER:
        pytest.skip("RAG_TEST_PG_CONNINFO absent")
    _clear_panel()
    with PgVectorStore(INDEXER) as s:
        yield s
    _clear_panel()


def _served(conninfo: str) -> set[tuple[str, str]]:
    """Documents du panel de test que lit l'API (vue `rag_documents_live`)."""
    with psycopg.connect(conninfo) as conn:
        rows = conn.execute("SELECT doc_id, chunk_id FROM rag_documents_live WHERE panel = %s", (PANEL,)).fetchall()
    return set(rows)


def test_insert_then_read_state(store):
    g = store.published_generation(PANEL) + 1
    store.insert(PANEL, [_row("a", "h1"), _row("b", "h2")], _vectors(2), MODEL, g)

    assert store.indexed_state(PANEL, g) == {"a": ("h1", MODEL), "b": ("h2", MODEL)}
    assert store.indexed_state(PANEL, g - 1) == {}
    assert store.has_pending(PANEL, g)


def test_a_generation_is_served_only_once_published(store):
    """R1 : tant que la génération n'est pas publiée, l'API (rag_reader, vue) lit l'état précédent, entier."""
    if not READER:
        pytest.skip("RAG_TEST_PG_READER_CONNINFO absent")
    g = store.published_generation(PANEL) + 1
    store.insert(PANEL, [_row("a", "h1"), _row("b", "h2")], _vectors(2), MODEL, g)
    store.publish(PANEL, g)

    store.retire(PANEL, ["a", "b"], g + 1)
    store.insert(PANEL, [_row("a", "h1-bis")], _vectors(1), MODEL, g + 1)
    assert _served(READER) == {("a", "h1"), ("b", "h2")}

    store.publish(PANEL, g + 1)
    assert store.published_generation(PANEL) == g + 1
    assert _served(READER) == {("a", "h1-bis")}


def test_retiring_an_unpublished_row_deletes_it(store):
    g = store.published_generation(PANEL) + 1
    store.insert(PANEL, [_row("a", "h1")], _vectors(1), MODEL, g)
    store.retire(PANEL, ["a"], g)

    assert store.indexed_state(PANEL, g) == {}
    assert not store.has_pending(PANEL, g)


def test_publishing_keeps_the_previous_generation_and_purges_older_ones(store):
    g = store.published_generation(PANEL) + 1
    for offset, chunk in enumerate(("v1", "v2", "v3")):
        store.retire(PANEL, ["a"], g + offset)
        store.insert(PANEL, [_row("a", chunk)], _vectors(1), MODEL, g + offset)
        store.publish(PANEL, g + offset)

    assert store.indexed_state(PANEL, g + 1) == {"a": ("v2", MODEL)}, "retour arrière d'une génération possible"
    assert store.indexed_state(PANEL, g) == {}, "les versions plus anciennes sont purgées"


def test_a_second_current_version_of_a_document_is_refused(store):
    """Un retrait oublié avant insertion échoue au lieu de servir deux versions du même document."""
    g = store.published_generation(PANEL) + 1
    store.insert(PANEL, [_row("a", "h1")], _vectors(1), MODEL, g)
    store.publish(PANEL, g)

    with pytest.raises(psycopg.errors.UniqueViolation):
        store.insert(PANEL, [_row("a", "h2")], _vectors(1), MODEL, g + 1)


def test_a_failed_batch_leaves_no_partial_write(store):
    g = store.published_generation(PANEL) + 1
    rows = [_row("a", "h1"), _row("b", "h2")]
    vectors = _vectors(2)
    vectors[1] = np.nan  # la première ligne est valide : elle doit être annulée avec la seconde
    with pytest.raises(psycopg.Error):
        store.insert(PANEL, rows, vectors, MODEL, g)

    assert store.indexed_state(PANEL, g) == {}


def test_advisory_lock_is_exclusive_between_connections(store):
    with PgVectorStore(INDEXER) as other:
        assert store.try_lock(PANEL) is True
        assert other.try_lock(PANEL) is False
        store.unlock(PANEL)
        assert other.try_lock(PANEL) is True
        other.unlock(PANEL)


def test_reader_sees_only_the_published_generation_and_cannot_write(store):
    if not READER:
        pytest.skip("RAG_TEST_PG_READER_CONNINFO absent")
    g = store.published_generation(PANEL) + 1
    store.insert(PANEL, [_row("a", "h1")], _vectors(1), MODEL, g)
    assert _served(READER) == set()
    store.publish(PANEL, g)
    assert _served(READER) == {("a", "h1")}
    with psycopg.connect(READER) as conn, pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("SELECT count(*) FROM rag_documents")
    with psycopg.connect(READER) as conn, pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("UPDATE rag_index_generation SET published = 1")


def test_indexer_cannot_change_the_schema(store):
    with psycopg.connect(INDEXER) as conn, pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("DROP TABLE rag_documents")


class _FailingStore(PgVectorStore):
    """Vraie base dont la connexion « tombe » après un nombre donné de lots insérés."""

    def __init__(self, conninfo: str, fail_after: int) -> None:
        super().__init__(conninfo)
        self.remaining = fail_after

    def insert(self, panel, rows, vectors, embedding_model, generation):
        if self.remaining == 0:
            raise ConnectionError("interruption simulée")
        self.remaining -= 1
        super().insert(panel, rows, vectors, embedding_model, generation)


def _gold(version: str) -> pl.DataFrame:
    rows = [{column: None for column in DOCUMENT_COLUMNS} | _row(f"d{i}", f"h{i}-{version}") for i in range(10)]
    return pl.DataFrame(rows, schema={c: pl.Utf8 for c in DOCUMENT_COLUMNS} | {"rs_dbsnp": pl.Int64})


def test_an_interrupted_indexation_keeps_serving_the_previous_index(store):
    """R1 de bout en bout : indexeur réel coupé après 2 lots, l'API lit l'index précédent, puis le nouveau entier."""
    if not READER:
        pytest.skip("RAG_TEST_PG_READER_CONNINFO absent")
    config = RagConfig(embedding=EmbeddingSettings(MODEL, Path("canari.json"), 0.995, 2, 60.0),
                       index=IndexSettings(max_delete_ratio=0.05))
    canary = Canary(MODEL, CANARY_PHRASES, np.stack([vector_for(p) for p in CANARY_PHRASES]))

    def run(target, version):
        return index_documents(PANEL, documents=_gold(version), store=target, client=FakeEmbeddingClient(),
                               config=config, canary=canary)

    run(store, "v1")
    before = _served(READER)
    with _FailingStore(INDEXER, fail_after=2) as failing, pytest.raises(ConnectionError):
        run(failing, "v2")
    assert _served(READER) == before

    report = run(store, "v2")
    assert report.embedded == 6, "la relance ne refait que les lots manquants"
    assert _served(READER) == {(f"d{i}", f"h{i}-v2") for i in range(10)}
