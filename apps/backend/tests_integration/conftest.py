"""Fixtures for the integration tests: the real app against the PostgreSQL and Redis of
compose.test.yml. Each test starts from empty tables; e-mails are recorded, not sent.
"""

import asyncio
import os
import re
import subprocess
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

import asyncpg
import httpx
import pytest
from litestar.testing import TestClient
from pyotp.totp import TOTP
from redis import Redis

from core.settings import settings
from features.assistant.rag_client import RagClient
from features.auth import controller as auth_controller
from features.auth.emails import Email

pytestmark = pytest.mark.integration

ADMIN_EMAIL = settings.ADMIN_EMAIL
ADMIN_PASSWORD = settings.ADMIN_PASSWORD
PASSWORD = "correct-horse-battery"

_TABLES = (
    "user_activity, usage_events, daily_usage, feedback, message_sources, messages, conversations, "
    "audit_log, app_settings, email_verification_tokens, password_reset_tokens, mfa_recovery_codes, users"
)


def sql(query: str, *args: Any) -> list[asyncpg.Record]:
    """Run one statement on a connection of its own (the app's pool lives in the client's loop)."""

    async def run() -> list[asyncpg.Record]:
        conn = await asyncpg.connect(
            host=settings.POSTGRES_HOST,
            port=settings.POSTGRES_PORT,
            user=settings.POSTGRES_USER,
            password=settings.POSTGRES_PASSWORD,
            database=settings.POSTGRES_DB,
        )
        try:
            return await conn.fetch(query, *args)
        finally:
            await conn.close()

    return asyncio.run(run())


@dataclass
class RecordingMailer:
    sent: list[tuple[str, Email]] = field(default_factory=list)

    async def send(self, to: str, email: Email) -> None:
        self.sent.append((to, email))

    def last_to(self, to: str) -> Email:
        return [email for recipient, email in self.sent if recipient == to][-1]

    def token_for(self, to: str) -> str:
        return token_in(self.last_to(to).text)


def token_in(text: str) -> str:
    match = re.search(r"token=([\w-]+)", text)
    assert match, "no token in the e-mail"
    return match.group(1)


@pytest.fixture(scope="session", autouse=True)
def migrated_database() -> None:
    try:
        sql("SELECT 1")
    except OSError:
        pytest.skip("PostgreSQL de compose.test.yml injoignable (make test-integration)")
    env = {**os.environ, "PICCOLO_CONF": "core.database"}
    subprocess.run(["piccolo", "migrations", "forwards", "all"], check=True, env=env, capture_output=True)


@pytest.fixture
def mailer(monkeypatch: pytest.MonkeyPatch) -> RecordingMailer:
    recording = RecordingMailer()
    monkeypatch.setattr(auth_controller, "mailer_factory", lambda: recording)
    return recording


class FakeRag:
    """Stands in for the RAG gateway: records the requests, answers what the test queued."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.replies: list[httpx.Response | Exception] = []

    def reply(self, response: httpx.Response | Exception) -> None:
        self.replies.append(response)

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        reply = self.replies.pop(0) if self.replies else httpx.Response(200, json=rag_answer())
        if isinstance(reply, Exception):
            raise reply
        return reply


def rag_answer(status: str = "answered", sources: int = 2, cost: float = 0.0012) -> dict:
    """A body shaped like PipelineResult.as_dict(include_trace=True) of the RAG."""
    return {
        "status": status,
        "answer": "Le variant est classé pathogène [1][2].",
        "history": ["Classé VUS jusqu'en 2019."],
        "sources": [
            {
                "doc_id": f"clinvar:{1000 + i}",
                "gene": "BRCA1",
                "variant": f"NM_007294.4(BRCA1):c.{68 + i}_{69 + i}del",
                "protein": "p.Glu23fs",
                "significance": "Pathogenic",
                "significance_fr": "Pathogène",
                "review_status": "reviewed by expert panel",
                "clinvar_variation_id": str(1000 + i),
                "clinvar_url": f"https://www.ncbi.nlm.nih.gov/clinvar/variation/{1000 + i}/",
                "refseq_url": "https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4",
                "archive": "2026-10",
                "previous_significance": None,
                "previous_significance_fr": None,
                "previous_until": None,
            }
            for i in range(sources)
        ],
        "disclaimer": "Information de recherche, pas un avis médical.",
        "scope_reason": None,
        "timings_ms": {"analysis": 1.0, "search": 20.0, "generation": 900.0, "total": 925.0},
        "trace": {"generation": {"provider_name": "groq", "model": "llama", "cost_usd": cost}},
        "request_id": "rag-req-1",
    }


@pytest.fixture
def rag() -> FakeRag:
    return FakeRag()


@pytest.fixture
def client(mailer: RecordingMailer, rag: FakeRag) -> Iterator[TestClient]:
    sql(f"TRUNCATE {_TABLES} CASCADE")
    Redis.from_url(settings.REDIS_URL).flushdb()
    from app import app

    with TestClient(app=app) as c:  # startup seeds the admin and opens the real RAG client
        real = app.state.rag
        app.state.rag = RagClient(
            httpx.AsyncClient(transport=httpx.MockTransport(rag.handler), base_url="http://rag-gateway")
        )
        yield c
        app.state.rag = real


def set_registration(mode: str) -> None:
    sql(
        "INSERT INTO app_settings (id, registration_mode) VALUES (1, $1) "
        "ON CONFLICT (id) DO UPDATE SET registration_mode = $1",
        mode,
    )


def login(client: TestClient, email: str, password: str = PASSWORD, remember: bool = False):
    client.cookies.clear()
    return client.post("/api/auth/login", json={"email": email, "password": password, "remember": remember})


@dataclass
class AdminFactor:
    """What the admin keeps after enrolment: the app's secret and the recovery codes shown once."""

    secret:         str
    recovery_codes: list[str]


_admin_factors: dict[str, AdminFactor] = {}


def admin_login(client: TestClient) -> AdminFactor:
    """Sign in through the admin page: password, then enrolment on first use, else a code from the app."""
    client.cookies.clear()
    start = client.post("/api/auth/admin/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert start.status_code == 200, start.text
    challenge = start.json()["challenge"]
    if start.json()["step"] == "enroll":
        secret = client.post("/api/auth/admin/totp/setup", json={"challenge": challenge}).json()["secret"]
        code = TOTP(secret).now()
        enabled = client.post("/api/auth/admin/totp/enable", json={"challenge": challenge, "code": code})
        assert enabled.status_code == 200, enabled.text
        factor = AdminFactor(secret, enabled.json()["recoveryCodes"])
        _admin_factors[ADMIN_EMAIL] = factor
        return factor
    factor = _admin_factors[ADMIN_EMAIL]
    # A code works once per 30 s step; tests sign in again within the same step.
    sql("UPDATE users SET totp_last_step = NULL WHERE email = $1", ADMIN_EMAIL)
    verified = client.post(
        "/api/auth/admin/totp/verify", json={"challenge": challenge, "code": TOTP(factor.secret).now()}
    )
    assert verified.status_code == 200, verified.text
    return factor


APPLICANT_PROFILE = {"fullName": "Awa Diop", "profession": "medical_biologist", "organization": "CHU de Fann"}


def register(client: TestClient, email: str, password: str = PASSWORD):
    return client.post(
        "/api/auth/register",
        json={
            **APPLICANT_PROFILE,
            "email": email,
            "password": password,
            "termsAccepted": True,
            "noPatientDataPledge": True,
        },
    )


def activate(client: TestClient, mailer: RecordingMailer, email: str):
    """Click the link of the last approval e-mail received by `email`."""
    return client.post("/api/auth/verify-email", json={"token": mailer.token_for(email)})


def requested_user(client: TestClient, mailer: RecordingMailer, email: str) -> None:
    """Submit the sign-up form: the request waits for the admin (`pending_review`)."""
    assert register(client, email).status_code == 202


def approved_user(client: TestClient, mailer: RecordingMailer, email: str) -> None:
    """Request approved by the admin: the account waits for its activation link (`pending_activation`)."""
    requested_user(client, mailer, email)
    user_id = sql("SELECT id FROM users WHERE email = $1", email)[0]["id"]
    admin_login(client)
    assert client.post(f"/api/admin/requests/{user_id}/approve").status_code == 200
    client.cookies.clear()


def active_user(client: TestClient, mailer: RecordingMailer, email: str) -> None:
    """Full path to `active`: request, admin approval, activation link; the user is left signed in."""
    approved_user(client, mailer, email)
    assert activate(client, mailer, email).status_code == 200
    assert login(client, email).status_code == 200
