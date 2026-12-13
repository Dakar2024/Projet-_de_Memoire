"""Indexation d'un panel, `gold/rag/documents` → `rag_documents` : nouvelle génération publiée d'un bloc, refus avant écriture."""
from __future__ import annotations

import logging
from dataclasses import dataclass

import polars as pl

from ingestion.config import PANEL_GENES
from RAG.src.chunking.chunker import check_token_lengths
from RAG.src.embeddings.canary import Canary, load_canary, verify_canary
from RAG.src.embeddings.embedder import EmbeddingClient
from RAG.src.ingestion.loader import load_gold_documents
from RAG.src.utils.config import (
    RagConfig,
    check_served_model,
    load_config,
    load_service_settings,
    served_fingerprint,
)
from RAG.src.utils.diff import check_deletion_guard, plan_sync
from RAG.src.utils.errors import IndexConsistencyError, IndexLockedError, RagConfigurationError
from RAG.src.vectordb.vector_store import PgVectorStore, VectorStore

log = logging.getLogger(__name__)

_PROGRESS_EVERY = 50


@dataclass(frozen=True)
class IndexReport:
    """Bilan d'une indexation."""

    panel: str
    deleted: int
    embedded: int
    unchanged: int
    canary_cosine: float
    # Génération publiée par ce run ; None si l'index servi était déjà égal au Gold.
    generation: int | None = None


def index_documents(
    panel: str,
    *,
    documents: pl.DataFrame,
    store: VectorStore,
    client,
    config: RagConfig,
    canary: Canary,
    force_deletions: bool = False,
) -> IndexReport:
    """Synchronise l'index du panel sur le Gold sous verrou, rendu même après un échec."""
    if not store.try_lock(panel):
        raise IndexLockedError(f"une indexation du panel {panel} est déjà en cours")
    try:
        report = _synchronise(
            panel, documents=documents, store=store, client=client,
            config=config, canary=canary, force_deletions=force_deletions,
        )
    except BaseException:
        _unlock_after_failure(store, panel)
        raise
    store.unlock(panel)
    return report


def _unlock_after_failure(store: VectorStore, panel: str) -> None:
    """Libère le verrou après un échec sans masquer l'erreur d'origine si le déverrouillage échoue aussi."""
    try:
        store.unlock(panel)
    except Exception:
        # Connexion tombée : le serveur a déjà rendu le verrou de session ; l'erreur utile est celle d'origine.
        log.exception("panel %s : unlock impossible après l'échec de l'indexation", panel)


def _synchronise(
    panel: str,
    *,
    documents: pl.DataFrame,
    store: VectorStore,
    client,
    config: RagConfig,
    canary: Canary,
    force_deletions: bool,
) -> IndexReport:
    """Construit la génération suivante à côté de celle servie, vérifie son égalité au Gold, puis la publie."""
    fingerprint = config.embedding.fingerprint
    cosine = verify_canary(client, canary, fingerprint, config.embedding.canary_min_cosine)
    gold = dict(zip(documents["doc_id"].to_list(), documents["chunk_id"].to_list(), strict=True))
    # Les lignes d'une tentative échouée restent dans la génération en cours : la relance ne refait que le reste.
    generation = store.published_generation(panel) + 1
    indexed = store.indexed_state(panel, generation)
    plan = plan_sync(gold, indexed, fingerprint)
    check_deletion_guard(plan, len(gold), len(indexed), config.index.max_delete_ratio, force_deletions)

    todo = documents.filter(pl.col("doc_id").is_in(plan.to_embed))
    if todo.height:
        check_token_lengths(
            todo["doc_id"].to_list(), todo["text"].to_list(), client.token_counts, client.max_input_length()
        )
    log.info("panel %s : %d à vectoriser, %d à supprimer, %d inchangés (canari %.6f)",
             panel, len(plan.to_embed), len(plan.to_delete), plan.unchanged, cosine)

    store.retire(panel, [*plan.to_delete, *plan.to_embed], generation)
    batches = todo.iter_slices(config.embedding.batch_size)
    for number, batch in enumerate(batches, start=1):
        store.insert(panel, batch.to_dicts(), client.embed(batch["text"].to_list()), fingerprint, generation)
        if number % _PROGRESS_EVERY == 0:
            log.info("panel %s : %d documents vectorisés", panel, min(number * config.embedding.batch_size, todo.height))

    expected = {doc_id: (chunk, fingerprint) for doc_id, chunk in gold.items()}
    actual = store.indexed_state(panel, generation)
    if actual != expected:
        missing = sorted(set(expected) - set(actual))
        extra = sorted(set(actual) - set(expected))
        stale = sorted(d for d in set(expected) & set(actual) if expected[d] != actual[d])
        raise IndexConsistencyError(
            f"index ≠ Gold pour {panel} : {len(missing)} manquants {missing[:5]}, "
            f"{len(extra)} en trop {extra[:5]}, {len(stale)} périmés {stale[:5]}"
        )
    published = generation if store.has_pending(panel, generation) else None
    if published is not None:
        store.publish(panel, published)
        log.info("panel %s : génération %d publiée", panel, published)
    return IndexReport(panel, len(plan.to_delete), len(plan.to_embed), plan.unchanged, cosine, published)


def run_index(panel: str, lake_uri: str | None = None, force_deletions: bool = False) -> IndexReport:
    """Indexe un panel avec les services réels (tâche Airflow `index_rag_documents`)."""
    if panel not in PANEL_GENES:
        raise RagConfigurationError(f"panel inconnu : {panel!r}")
    config = load_config()
    services = load_service_settings()
    # Identité du modèle d'abord (export.json servi) ; le canari ne prouve que l'égalité avec la référence.
    check_served_model(config.embedding.fingerprint, served_fingerprint(services.served_model_dir))
    canary = load_canary(config.embedding.canary_path)
    client = EmbeddingClient(
        services.embeddings_url, services.embeddings_api_key, timeout_s=config.embedding.request_timeout_s
    )
    documents = load_gold_documents(panel, lake_uri)
    with PgVectorStore(services.pg_conninfo) as store:
        report = index_documents(
            panel, documents=documents, store=store, client=client,
            config=config, canary=canary, force_deletions=force_deletions,
        )
    log.info("indexation %s terminée : %s", panel, report)
    return report
