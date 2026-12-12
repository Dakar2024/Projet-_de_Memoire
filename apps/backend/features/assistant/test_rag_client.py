import asyncio
import json

import httpx
import pytest

from core.settings import settings
from features.assistant.rag_client import RagClient, build_http_client
from features.assistant.rag_errors import AssistantError


def test_gateway_client_carries_the_key_and_a_longer_timeout(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "RAG_API_KEY", "secret-key")
    client = build_http_client()
    assert client.headers["x-api-key"] == "secret-key"
    assert client.timeout.read == settings.RAG_TIMEOUT_S > 130  # nginx gives up at 130 s
    assert str(client.base_url).rstrip("/") == settings.RAG_BASE_URL


def test_a_source_keeps_its_refseq_link():
    body = {"status": "answered", "answer": "a", "disclaimer": "d", "sources": [
        {"doc_id": "clinvar:1", "refseq_url": "https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4"}]}
    transport = httpx.MockTransport(lambda _: httpx.Response(200, json=body))
    rag = RagClient(httpx.AsyncClient(transport=transport, base_url="http://rag"))
    answer = asyncio.run(rag.ask("question"))
    assert answer.sources[0].refseq_url == "https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4"


def test_the_interface_language_is_sent_only_when_known():
    bodies: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(request.content)
        return httpx.Response(200, json={"status": "answered", "answer": "a", "disclaimer": "d"})

    rag = RagClient(httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://rag"))
    asyncio.run(rag.ask("question", "en"))
    asyncio.run(rag.ask("question"))
    assert json.loads(bodies[0]) == {"question": "question", "trace": True, "lang": "en"}
    assert json.loads(bodies[1]) == {"question": "question", "trace": True}


def test_the_previous_question_is_sent_when_there_is_one():
    bodies: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(request.content)
        return httpx.Response(200, json={"status": "conversational", "answer": "Bonjour !", "disclaimer": ""})

    rag = RagClient(httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://rag"))
    answer = asyncio.run(rag.ask("BRCA2 c.5946del ?", None, "Is BRCA1 c.5266dup pathogenic?"))
    assert json.loads(bodies[0])["previous_question"] == "Is BRCA1 c.5266dup pathogenic?"
    assert answer.status == "conversational"


def test_unexpected_answer_shape_is_an_internal_error():
    transport = httpx.MockTransport(lambda _: httpx.Response(200, json={"status": "new-status"}))
    rag = RagClient(httpx.AsyncClient(transport=transport, base_url="http://rag"))
    with pytest.raises(AssistantError) as info:
        asyncio.run(rag.ask("question"))
    assert (info.value.code, info.value.status) == ("internal", 500)
