"""Accès à la base vectorielle (PostgreSQL + pgvector) : interface `VectorStore` et implémentation réelle.

Chaque ligne vaut de `generation_from` à `generation_to` exclue ; l'API ne lit que la génération publiée
(vue `rag_documents_live`), si bien qu'une génération en construction ou incomplète n'est jamais servie.
"""
from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Protocol, Self

import numpy as np
import psycopg
from pgvector.psycopg import register_vector

from RAG.src.embeddings.embedder import EMBEDDING_DIM

_INSERT = """
INSERT INTO rag_documents (
    panel, doc_id, chunk_id, doc_type, text, gene_symbol, clinical_significance,
    review_status, rs_dbsnp, hgvs_c, hgvs_p, clinvar_variation_id, clinvar_url, refseq_url,
    source_version, collected_at, embedding, embedding_model, indexed_at, generation_from
) VALUES (
    %(panel)s, %(doc_id)s, %(chunk_id)s, %(doc_type)s, %(text)s, %(gene_symbol)s,
    %(clinical_significance)s, %(review_status)s, %(rs_dbsnp)s, %(hgvs_c)s, %(hgvs_p)s,
    %(clinvar_variation_id)s, %(clinvar_url)s, %(refseq_url)s, %(source_version)s, %(collected_at)s,
    %(embedding)s, %(embedding_model)s, now(), %(generation)s
)
"""

# Délais de la connexion d'indexation : sans eux, seule l'échéance de 6 h de la tâche borne une base muette.
CONNECT_TIMEOUT_S = 10
# Le plus long ordre (DELETE d'un panel entier) prend quelques secondes : 5 min laisse une marge large.
STATEMENT_TIMEOUT_MS = 300_000

_ROW_FIELDS = (
    "doc_id", "chunk_id", "doc_type", "text", "gene_symbol", "clinical_significance",
    "review_status", "rs_dbsnp", "hgvs_c", "hgvs_p", "clinvar_variation_id", "clinvar_url",
    "refseq_url", "source_version", "collected_at",
)


def _lock_key(panel: str) -> str:
    """Clé du verrou consultatif d'indexation d'un panel."""
    return f"rag_index:{panel}"


class VectorStore(Protocol):
    """Interface de la base vectorielle dont dépend l'indexation."""

    def try_lock(self, panel: str) -> bool: ...
    def unlock(self, panel: str) -> None: ...
    def published_generation(self, panel: str) -> int: ...
    def indexed_state(self, panel: str, generation: int) -> dict[str, tuple[str, str]]: ...
    def retire(self, panel: str, doc_ids: Sequence[str], generation: int) -> None: ...
    def insert(
        self,
        panel: str,
        rows: Sequence[Mapping[str, object]],
        vectors: np.ndarray,
        embedding_model: str,
        generation: int,
    ) -> None: ...
    def has_pending(self, panel: str, generation: int) -> bool: ...
    def publish(self, panel: str, generation: int) -> None: ...


class PgVectorStore:
    """Connexion unique pour toute l'indexation (le verrou appartient à la session), une transaction par écriture."""

    def __init__(self, conninfo: str) -> None:
        self._conninfo = conninfo
        self._conn: psycopg.Connection | None = None

    def __enter__(self) -> Self:
        conn = psycopg.connect(self._conninfo, autocommit=True, connect_timeout=CONNECT_TIMEOUT_S)
        try:
            conn.execute("SELECT set_config('statement_timeout', %s, false)", (str(STATEMENT_TIMEOUT_MS),))
            register_vector(conn)
        except BaseException:
            # `__exit__` n'est pas appelé si `__enter__` échoue : sans ceci la connexion fuit.
            conn.close()
            raise
        self._conn = conn
        return self

    def __exit__(self, *exc_info) -> None:
        if self._conn is not None:
            self._conn.close()
            self._conn = None

    @property
    def _db(self) -> psycopg.Connection:
        if self._conn is None:
            raise RuntimeError("PgVectorStore s'utilise dans un bloc `with`")
        return self._conn

    def try_lock(self, panel: str) -> bool:
        """Prend le verrou du panel sans attendre ; renvoie False s'il est déjà pris."""
        row = self._db.execute("SELECT pg_try_advisory_lock(hashtext(%s))", (_lock_key(panel),)).fetchone()
        return bool(row and row[0])

    def unlock(self, panel: str) -> None:
        """Libère le verrou du panel."""
        self._db.execute("SELECT pg_advisory_unlock(hashtext(%s))", (_lock_key(panel),))

    def published_generation(self, panel: str) -> int:
        """Renvoie la génération servie du panel ; 0 s'il n'a jamais été publié."""
        row = self._db.execute(
            "SELECT published FROM rag_index_generation WHERE panel = %s", (panel,)
        ).fetchone()
        return row[0] if row else 0

    def indexed_state(self, panel: str, generation: int) -> dict[str, tuple[str, str]]:
        """Renvoie, par `doc_id` visible dans la génération, son `chunk_id` et son modèle d'embedding."""
        rows = self._db.execute(
            "SELECT doc_id, chunk_id, embedding_model FROM rag_documents "
            "WHERE panel = %s AND generation_from <= %s AND (generation_to IS NULL OR generation_to > %s)",
            (panel, generation, generation),
        ).fetchall()
        return {doc_id: (chunk, model) for doc_id, chunk, model in rows}

    def retire(self, panel: str, doc_ids: Sequence[str], generation: int) -> None:
        """Retire des documents de la génération en construction, en une transaction ; la génération servie les garde."""
        if not doc_ids:
            return
        ids = list(doc_ids)
        with self._db.transaction():
            # Ligne déjà écrite pour cette génération (tentative échouée) : jamais servie, donc supprimée.
            self._db.execute(
                "DELETE FROM rag_documents WHERE panel = %s AND doc_id = ANY(%s) "
                "AND generation_from = %s AND generation_to IS NULL",
                (panel, ids, generation),
            )
            self._db.execute(
                "UPDATE rag_documents SET generation_to = %s WHERE panel = %s AND doc_id = ANY(%s) "
                "AND generation_from < %s AND generation_to IS NULL",
                (generation, panel, ids, generation),
            )

    def insert(
        self,
        panel: str,
        rows: Sequence[Mapping[str, object]],
        vectors: np.ndarray,
        embedding_model: str,
        generation: int,
    ) -> None:
        """Insère un lot de documents et leurs vecteurs dans la génération en construction, en une transaction."""
        if vectors.shape != (len(rows), EMBEDDING_DIM):
            raise ValueError(f"{len(rows)} lignes pour des vecteurs de forme {vectors.shape}")
        # float32 numpy : psycopg refuse une liste Python pour une colonne `vector`.
        params = [
            {**{field: row[field] for field in _ROW_FIELDS}, "panel": panel,
             "embedding": vector.astype(np.float32), "embedding_model": embedding_model,
             "generation": generation}
            for row, vector in zip(rows, vectors, strict=True)
        ]
        with self._db.transaction(), self._db.cursor() as cursor:
            cursor.executemany(_INSERT, params)

    def has_pending(self, panel: str, generation: int) -> bool:
        """Indique si la génération diffère de la précédente (lignes ajoutées ou retirées)."""
        row = self._db.execute(
            "SELECT EXISTS (SELECT 1 FROM rag_documents WHERE panel = %s "
            "AND (generation_from = %s OR generation_to = %s))",
            (panel, generation, generation),
        ).fetchone()
        return bool(row and row[0])

    def publish(self, panel: str, generation: int) -> None:
        """Sert la génération d'un bloc, et purge les versions antérieures à la précédente (gardée pour revenir)."""
        with self._db.transaction():
            self._db.execute(
                "INSERT INTO rag_index_generation (panel, published) VALUES (%s, %s) "
                "ON CONFLICT (panel) DO UPDATE SET published = EXCLUDED.published",
                (panel, generation),
            )
            self._db.execute(
                "DELETE FROM rag_documents WHERE panel = %s AND generation_to < %s", (panel, generation)
            )
