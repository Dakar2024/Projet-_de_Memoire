"""Faux service d'embedding et fausse base, qui respectent les interfaces réelles,
pour tester l'algorithme d'indexation sans conteneur."""

from __future__ import annotations

import hashlib

import numpy as np


def vector_for(text: str) -> np.ndarray:
    seed = int(hashlib.sha256(text.encode()).hexdigest()[:8], 16)
    v = np.random.default_rng(seed).normal(size=768).astype(np.float32)
    return v / np.linalg.norm(v)


class FakeEmbeddingClient:
    def __init__(self, max_tokens: int = 512):
        self.max_tokens = max_tokens
        self.embedded: list[str] = []

    def max_input_length(self) -> int:
        return self.max_tokens

    def token_counts(self, texts):
        return [len(text.split()) + 2 for text in texts]

    def embed(self, texts):
        self.embedded.extend(texts)
        return np.stack([vector_for(text) for text in texts])


class InMemoryStore:
    """Base en mémoire qui reproduit les générations de `PgVectorStore` : versions datées et pointeur publié."""

    def __init__(self, fail_after_upserts: int | None = None):
        self.rows: list[dict] = []
        self.published: dict[str, int] = {}
        self.locked: set[str] = set()
        self.upserts = 0
        self.writes = 0
        self._fail_after = fail_after_upserts

    def try_lock(self, panel):
        if panel in self.locked:
            return False
        self.locked.add(panel)
        return True

    def unlock(self, panel):
        self.locked.discard(panel)

    def published_generation(self, panel):
        return self.published.get(panel, 0)

    def _visible(self, panel, generation):
        return [row for row in self.rows if row["panel"] == panel and row["generation_from"] <= generation
                and (row["generation_to"] is None or row["generation_to"] > generation)]

    def indexed_state(self, panel, generation):
        return {row["doc_id"]: (row["chunk_id"], row["embedding_model"]) for row in self._visible(panel, generation)}

    def served_state(self, panel):
        """État que lirait l'API (vue `rag_documents_live`) ; propre au faux, pour les assertions."""
        return self.indexed_state(panel, self.published_generation(panel))

    def retire(self, panel, doc_ids, generation):
        if not doc_ids:
            return
        self.writes += 1
        retired = set(doc_ids)
        current = [row for row in self.rows
                   if row["panel"] == panel and row["doc_id"] in retired and row["generation_to"] is None]
        for row in current:
            if row["generation_from"] == generation:
                self.rows.remove(row)
            else:
                row["generation_to"] = generation

    def insert(self, panel, rows, vectors, embedding_model, generation):
        if self._fail_after is not None and self.upserts >= self._fail_after:
            raise ConnectionError("interruption simulée")
        self.upserts += 1
        self.writes += 1
        for row, vector in zip(rows, vectors, strict=True):
            self.rows.append({**row, "panel": panel, "embedding": vector, "embedding_model": embedding_model,
                              "generation_from": generation, "generation_to": None})

    def has_pending(self, panel, generation):
        return any(row["panel"] == panel and generation in (row["generation_from"], row["generation_to"])
                   for row in self.rows)

    def publish(self, panel, generation):
        self.writes += 1
        self.published[panel] = generation
        self.rows = [row for row in self.rows if row["panel"] != panel
                     or row["generation_to"] is None or row["generation_to"] >= generation]
