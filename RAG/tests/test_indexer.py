from pathlib import Path

import numpy as np
import polars as pl
import pytest

from RAG.src.embeddings.canary import CANARY_PHRASES, Canary
from RAG.src.ingestion.indexer import index_documents
from RAG.src.ingestion.loader import DOCUMENT_COLUMNS
from RAG.src.utils.config import EmbeddingSettings, IndexSettings, RagConfig
from RAG.src.utils.errors import (
    CanaryMismatchError,
    DocumentTooLongError,
    IndexConsistencyError,
    IndexLockedError,
    MassDeletionError,
)
from RAG.tests.fakes import FakeEmbeddingClient, InMemoryStore, vector_for

FP = "modele@abc+onnx:123"


def _config(batch_size: int = 2) -> RagConfig:
    return RagConfig(
        embedding=EmbeddingSettings(FP, Path("canari.json"), 0.995, batch_size, 60.0),
        index=IndexSettings(max_delete_ratio=0.05),
    )


def _canary(fingerprint: str = FP) -> Canary:
    return Canary(fingerprint, CANARY_PHRASES, np.stack([vector_for(p) for p in CANARY_PHRASES]))


def _documents(n: int, version: str = "v1") -> pl.DataFrame:
    rows = []
    for i in range(n):
        text = f"document {i} {version}"
        rows.append({column: None for column in DOCUMENT_COLUMNS} | {
            "doc_id": f"clinvar:{i:03d}", "chunk_id": f"h-{i}-{version}", "doc_type": "variant",
            "text": text, "gene_symbol": "BRCA1",
        })
    return pl.DataFrame(rows, schema={c: pl.Utf8 for c in DOCUMENT_COLUMNS} | {"rs_dbsnp": pl.Int64})


def _run(store, client, documents, **kwargs):
    return index_documents("brca", documents=documents, store=store, client=client,
                           config=kwargs.pop("config", _config()), canary=kwargs.pop("canary", _canary()),
                           **kwargs)


def test_first_run_indexes_every_document():
    store, client = InMemoryStore(), FakeEmbeddingClient()

    report = _run(store, client, _documents(5))

    assert (report.embedded, report.deleted, report.unchanged) == (5, 0, 0)
    assert report.generation == 1
    assert len(store.served_state("brca")) == 5
    assert store.locked == set()


def test_replaying_the_same_gold_embeds_and_writes_nothing():
    store, client = InMemoryStore(), FakeEmbeddingClient()
    _run(store, client, _documents(5))
    writes, embedded = store.writes, len(client.embedded)

    report = _run(store, client, _documents(5))

    assert report.embedded == 0 and report.unchanged == 5
    assert report.generation is None, "rien n'a changé : aucune nouvelle génération publiée"
    assert store.published_generation("brca") == 1
    assert store.writes == writes
    # Seul le canari a été vectorisé au second passage.
    assert client.embedded[embedded:] == list(CANARY_PHRASES)


def test_only_changed_documents_are_reembedded():
    store, client = InMemoryStore(), FakeEmbeddingClient()
    documents = _documents(4)
    _run(store, client, documents)
    changed = documents.with_columns(
        pl.when(pl.col("doc_id") == "clinvar:002").then(pl.lit("h-2-v2")).otherwise(pl.col("chunk_id")).alias("chunk_id")
    )

    report = _run(store, client, changed)

    assert report.embedded == 1
    assert store.served_state("brca")["clinvar:002"] == ("h-2-v2", FP)


def test_a_document_gone_from_gold_is_deleted():
    store, client = InMemoryStore(), FakeEmbeddingClient()
    _run(store, client, _documents(40))

    report = _run(store, client, _documents(40).filter(pl.col("doc_id") != "clinvar:007"))

    assert report.deleted == 1
    assert "clinvar:007" not in store.served_state("brca")


def test_resumes_after_an_interruption_without_recomputing():
    """Une indexation coupée au milieu ne refait, à la relance, que les lots manquants."""
    store, client = InMemoryStore(fail_after_upserts=2), FakeEmbeddingClient()
    with pytest.raises(ConnectionError):
        _run(store, client, _documents(10))
    assert store.served_state("brca") == {}, "une génération incomplète n'est jamais servie"
    assert len(store.indexed_state("brca", 1)) == 4
    assert store.locked == set(), "le verrou doit être rendu même après une erreur"

    store._fail_after = None
    resumed = FakeEmbeddingClient()
    report = _run(store, resumed, _documents(10))

    assert report.embedded == 6 and report.unchanged == 4
    assert report.generation == 1
    assert len(resumed.embedded) == len(CANARY_PHRASES) + 6
    assert len(store.served_state("brca")) == 10


def test_a_failed_update_keeps_serving_the_previous_complete_index():
    """Échec au milieu d'une mise à jour : l'API lit toujours l'index précédent, entier et non mélangé."""
    store, client = InMemoryStore(), FakeEmbeddingClient()
    _run(store, client, _documents(40))
    before = store.served_state("brca")
    store._fail_after = store.upserts + 1

    with pytest.raises(ConnectionError):
        _run(store, client, _documents(40, version="v2").filter(pl.col("doc_id") != "clinvar:007"))

    assert store.served_state("brca") == before
    assert store.published_generation("brca") == 1


def test_a_resumed_update_replaces_rows_left_by_the_failed_attempt():
    """Le Gold a encore changé entre l'échec et la relance : les lignes non publiées périmées sont remplacées."""
    store, client = InMemoryStore(), FakeEmbeddingClient()
    _run(store, client, _documents(4))
    store._fail_after = store.upserts + 1
    with pytest.raises(ConnectionError):
        _run(store, client, _documents(4, version="v2"))

    store._fail_after = None
    report = _run(store, client, _documents(4, version="v3"))

    assert report.generation == 2
    assert store.served_state("brca") == {f"clinvar:{i:03d}": (f"h-{i}-v3", FP) for i in range(4)}


def test_publishing_keeps_only_the_previous_generation_for_rollback():
    """Retour arrière possible d'une génération ; les versions plus anciennes sont purgées."""
    store, client = InMemoryStore(), FakeEmbeddingClient()
    for version in ("v1", "v2", "v3"):
        _run(store, client, _documents(4, version=version))

    assert store.published_generation("brca") == 3
    assert {chunk for chunk, _ in store.indexed_state("brca", 2).values()} == {f"h-{i}-v2" for i in range(4)}
    assert not any(row["chunk_id"].endswith("v1") for row in store.rows)


def test_second_indexation_of_the_same_panel_is_refused():
    store = InMemoryStore()
    store.try_lock("brca")

    with pytest.raises(IndexLockedError):
        _run(store, FakeEmbeddingClient(), _documents(3))
    assert store.served_state("brca") == {}


def test_a_wrong_model_writes_nothing():
    store, client = InMemoryStore(), FakeEmbeddingClient()

    with pytest.raises(CanaryMismatchError):
        _run(store, client, _documents(3), canary=_canary("autre@modele"))
    assert store.writes == 0


def test_an_overlong_document_writes_nothing_not_even_deletions():
    store, client = InMemoryStore(), FakeEmbeddingClient()
    _run(store, client, _documents(40))
    documents = _documents(40).filter(pl.col("doc_id") != "clinvar:000").with_columns(
        pl.when(pl.col("doc_id") == "clinvar:001").then(pl.lit("mot " * 600)).otherwise(pl.col("text")).alias("text"),
        pl.when(pl.col("doc_id") == "clinvar:001").then(pl.lit("h-long")).otherwise(pl.col("chunk_id")).alias("chunk_id"),
    )
    writes = store.writes

    with pytest.raises(DocumentTooLongError, match="clinvar:001"):
        _run(store, client, documents)
    assert store.writes == writes


def test_refuses_to_index_an_empty_gold():
    store, client = InMemoryStore(), FakeEmbeddingClient()
    _run(store, client, _documents(3))

    with pytest.raises(MassDeletionError, match="vide"):
        _run(store, client, _documents(0))
    assert len(store.served_state("brca")) == 3


def test_force_deletions_allows_a_real_mass_removal():
    store, client = InMemoryStore(), FakeEmbeddingClient()
    _run(store, client, _documents(10))

    with pytest.raises(MassDeletionError):
        _run(store, client, _documents(5))
    report = _run(store, client, _documents(5), force_deletions=True)

    assert report.deleted == 5


def test_a_store_that_loses_writes_is_detected():
    class LossyStore(InMemoryStore):
        def insert(self, panel, rows, vectors, embedding_model, generation):
            super().insert(panel, rows[:-1], vectors[:-1], embedding_model, generation)

    store = LossyStore()
    with pytest.raises(IndexConsistencyError):
        _run(store, FakeEmbeddingClient(), _documents(4))
    assert store.published_generation("brca") == 0, "un index incohérent n'est jamais publié"


def test_other_panels_are_untouched():
    store, client = InMemoryStore(), FakeEmbeddingClient()
    store.insert("sickle", [{"doc_id": "gene:HBB", "chunk_id": "x"}], np.zeros((1, 768), np.float32), FP, 1)
    store.publish("sickle", 1)

    _run(store, client, _documents(3))

    assert store.served_state("sickle") == {"gene:HBB": ("x", FP)}
    assert store.published_generation("sickle") == 1


def test_run_index_refuses_a_served_model_other_than_the_configured_one(monkeypatch):
    """Refus permanent, avant le canari, la lecture du Gold et toute connexion."""
    from types import SimpleNamespace

    from RAG.src.ingestion import indexer
    from RAG.src.utils.errors import RagConfigurationError

    def untouched(*args, **kwargs):
        raise AssertionError("rien ne doit être lu ni joint avant le contrôle d'empreinte")

    monkeypatch.setattr(indexer, "load_config", _config)
    monkeypatch.setattr(indexer, "load_service_settings",
                        lambda: SimpleNamespace(served_model_dir=Path("/nulle/part")))
    monkeypatch.setattr(indexer, "served_fingerprint", lambda model_dir: "biobert@def+onnx:456")
    for name in ("load_canary", "load_gold_documents", "PgVectorStore", "EmbeddingClient"):
        monkeypatch.setattr(indexer, name, untouched)

    with pytest.raises(RagConfigurationError, match="biobert@def\\+onnx:456"):
        indexer.run_index("brca")


class _UnlockFailsStore(InMemoryStore):
    """Base dont la connexion tombe : le déverrouillage échoue à son tour."""

    def unlock(self, panel):
        raise ConnectionError("connexion perdue pendant unlock")


def test_a_failing_unlock_does_not_hide_the_original_error(caplog):
    """La connexion tombée emporte le verrou côté serveur : l'erreur utile est celle d'origine."""
    store, client = _UnlockFailsStore(fail_after_upserts=1), FakeEmbeddingClient()
    with pytest.raises(ConnectionError, match="interruption simulée"):
        _run(store, client, _documents(10))
    assert "unlock" in caplog.text


def test_a_failing_unlock_after_a_successful_run_is_reported():
    """Sans erreur d'origine, l'échec du déverrouillage reste visible (relance sans recalcul)."""
    store, client = _UnlockFailsStore(), FakeEmbeddingClient()
    with pytest.raises(ConnectionError, match="pendant unlock"):
        _run(store, client, _documents(3))
