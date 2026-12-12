"""Pipeline d'une question (recherche puis génération) ; un emplacement par fil, jamais partagé (connexion psycopg)."""
from __future__ import annotations

import contextlib
import functools
import queue
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol, Self

import psycopg
import requests

from RAG.src.generation import messages
from RAG.src.generation.answer import Answer, generate_answer
from RAG.src.generation.conversation import Topic, detect_conversation
from RAG.src.generation.language import Language, answer_language
from RAG.src.llm.common import LlmCall
from RAG.src.retrieval.analysis import QueryAnalysis
from RAG.src.retrieval.identifiers import extract_identifiers
from RAG.src.retrieval.retriever import PANELS, Searcher, SearchResult, SearchTrace, build_llm_client
from RAG.src.utils.config import DEFAULT_CONFIG_PATH, LlmProfile, load_generation_config, load_service_settings


def _quietly(close: Callable[[], object]) -> None:
    """Nettoie sur un chemin d'erreur en ignorant son propre échec (l'erreur d'origine prime)."""
    # L'erreur d'origine est relevée par l'appelant : celle du nettoyage est ignorée.
    with contextlib.suppress(Exception):
        close()


@dataclass(frozen=True)
class PipelineResult:
    """Réponse, recherche et durées d'une question."""

    answer: Answer
    search: SearchResult
    timings_ms: dict[str, float]

    def as_dict(self, include_trace: bool) -> dict:
        """Construit le corps de réponse de l'API ; la trace seulement sur demande."""
        a = self.answer
        data = {"status": a.status, "language": a.language, "answer": a.answer, "history": list(a.history),
                "sources": [s.as_dict() for s in a.sources], "disclaimer": a.disclaimer,
                "scope_reason": a.scope_reason, "timings_ms": dict(self.timings_ms)}
        if include_trace:
            data["trace"] = self.search.as_dict()["trace"]
            data["trace"]["generation"] = {"provider_name": a.provider_name, "model": a.model,
                                           "cost_usd": a.cost_usd, "rejected": a.rejected, "from_llm": a.from_llm}
        return data


def _conversation_result(question: str, topic: Topic, language: Language) -> PipelineResult:
    """Construit la réponse fixe d'un message de conversation : ni recherche, ni LLM, ni source."""
    answer = Answer(status="conversational", answer=messages.conversation(topic, language), sources=(), disclaimer="",
                    scope_reason=None, rejected=None, provider_name=None, model=None, cost_usd=0.0, latency_ms=0.0,
                    from_llm=False, language=language)
    trace = SearchTrace(mode="conversation", identifiers=extract_identifiers(question),
                        analysis=QueryAnalysis(english_query="", significance="none", disease=None, available=False,
                                               profile="none"))
    empty = SearchResult(question=question, documents=(), trace=trace)
    return PipelineResult(answer=answer, search=empty, timings_ms={"analysis": 0.0, "search": 0.0,
                                                                   "generation": 0.0, "total": 0.0})


def answer_question(question: str, *, search: Callable[[str], SearchResult],
                    generate: Callable[[str, SearchResult], Answer], language: Language = "fr",
                    clock: Callable[[], float] = time.perf_counter) -> PipelineResult:
    """Enchaîne recherche et génération en les chronométrant ; un message de conversation n'appelle ni l'une ni l'autre."""
    topic = detect_conversation(question)
    if topic is not None:
        return _conversation_result(question, topic, language)
    start = clock()
    result = search(question)
    searched = clock()
    answer = generate(question, result)
    end = clock()
    analysis_ms = float(result.trace.timings_ms.get("analysis", 0.0))
    return PipelineResult(answer=answer, search=result, timings_ms={
        "analysis": analysis_ms, "search": (searched - start) * 1000,
        "generation": answer.latency_ms, "total": (end - start) * 1000})


class GenerationClient(Protocol):
    """Client de génération : Groq, ou une enveloppe (cache de la recette) qui l'imite."""

    def complete_json(self, profile: LlmProfile, *, system: str, user: str, schema_name: str,
                      schema: dict, max_tokens: int) -> LlmCall: ...
    def close(self) -> None: ...


@dataclass
class Slot:
    """Emplacement : un `Searcher` (une connexion PostgreSQL) et un client de génération."""

    searcher: Searcher
    generator: GenerationClient


class QuestionPipeline:
    """Ouvre `slots` emplacements à l'entrée et les ferme à la sortie ; `acquire` ne bloque jamais."""

    def __init__(self, slots: int, *, config_path: Path = DEFAULT_CONFIG_PATH, env=None,
                 analysis_cache_path: Path | None = None) -> None:
        if analysis_cache_path is not None and slots > 1:
            raise ValueError("le cache d'analyse exige un seul emplacement")
        self._n = slots
        self._config_path, self._env, self._cache_path = config_path, env, analysis_cache_path
        self._generation = load_generation_config(config_path)
        self._free: queue.Queue[Slot] = queue.Queue()
        self._all: list[Slot] = []
        self._busy: set[int] = set()
        self._lock = threading.Lock()

    def __enter__(self) -> Self:
        """Ouvre tous les emplacements, ou referme ceux déjà ouverts en cas d'échec."""
        try:
            for _ in range(self._n):
                searcher = Searcher(config_path=self._config_path, env=self._env, cache_path=self._cache_path)
                try:
                    searcher.__enter__()
                except BaseException:
                    # Base non ouverte : fermer quand même les sessions HTTP.
                    _quietly(searcher.close)
                    raise
                try:
                    generator = build_llm_client(self._generation.profile, self._env, self._generation.timeout_s)
                except BaseException:
                    _quietly(functools.partial(searcher.__exit__, None, None, None))
                    raise
                slot = Slot(searcher, generator)
                self._all.append(slot)
                self._free.put(slot)
        except BaseException:
            _quietly(lambda: self.__exit__(None, None, None))
            raise
        return self

    def __exit__(self, *exc_info) -> None:
        """Ferme tous les emplacements, même si l'un d'eux échoue ; relève la première erreur."""
        first: BaseException | None = None
        for slot in self._all:
            for close in (functools.partial(slot.searcher.__exit__, None, None, None), slot.generator.close):
                try:
                    close()
                except Exception as exc:  # noqa: BLE001 - on ferme tout avant de relever
                    first = first or exc
        self._all.clear()
        self._busy.clear()
        self._free = queue.Queue()
        if first is not None:
            raise first

    def acquire(self) -> Slot | None:
        """Prend un emplacement libre, ou None s'il n'y en a pas."""
        try:
            slot = self._free.get_nowait()
        except queue.Empty:
            return None
        with self._lock:
            self._busy.add(id(slot))
        return slot

    def release(self, slot: Slot) -> None:
        """Rend un emplacement acquis ; un double rendu lève (il ferait partager une connexion)."""
        with self._lock:
            if id(slot) not in self._busy:
                raise RuntimeError("emplacement non acquis ou déjà rendu")
            self._busy.remove(id(slot))
        self._free.put(slot)

    def ask(self, slot: Slot, question: str, interface_language: Language | None = None,
            previous_question: str | None = None) -> PipelineResult:
        """Répond dans la langue de la question, sinon de la question précédente, sinon de l'interface."""
        g = self._generation
        language = answer_language(question, interface_language, previous=previous_question)
        return answer_question(
            question, search=slot.searcher.search, language=language,
            generate=lambda q, r: generate_answer(q, r, client=slot.generator, profile=g.profile,
                                                  max_tokens=g.max_tokens, language=language))

    def ready(self) -> dict[str, bool]:
        """Indique si la base, l'index et le service d'embedding répondent (connexion courte, hors emplacement)."""
        services = load_service_settings(self._env)
        status = {"database": False, "embeddings": False, "index": False}
        try:
            with psycopg.connect(services.pg_conninfo, connect_timeout=5) as conn:
                row = conn.execute("SELECT EXISTS (SELECT 1 FROM rag_documents_live WHERE panel = ANY(%s::text[]))",
                                   (list(PANELS),)).fetchone()
            status["database"] = True
            status["index"] = bool(row and row[0])
        except psycopg.Error:
            pass
        try:
            status["embeddings"] = requests.get(f"{services.embeddings_url}/health", timeout=5).status_code == 200
        except requests.RequestException:
            pass
        return status
