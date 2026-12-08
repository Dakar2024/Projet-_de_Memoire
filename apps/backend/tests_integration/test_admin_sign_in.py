"""Admin entry point: password then authenticator code; the user page never opens an admin session."""

import pytest
from litestar.testing import TestClient
from pyotp.totp import TOTP

from core.settings import settings
from features.auth.helpers import create_access_token
from tests_integration.conftest import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    RecordingMailer,
    active_user,
    admin_login,
    login,
    sql,
)

pytestmark = pytest.mark.integration


def _start(client: TestClient, email: str = ADMIN_EMAIL, password: str = ADMIN_PASSWORD):
    client.cookies.clear()
    return client.post("/api/auth/admin/login", json={"email": email, "password": password})


def test_the_user_page_refuses_the_admin(client: TestClient):
    response = login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    assert response.status_code == 403
    assert response.json()["error"] == "admin_sign_in_required"
    assert "access_token" not in response.cookies


def test_a_wrong_admin_password_reveals_nothing(client: TestClient):
    response = _start(client, password="wrong-password-123")
    assert response.status_code == 401
    assert response.json()["error"] == "invalid_credentials"


def test_a_regular_account_cannot_use_the_admin_page(client: TestClient, mailer: RecordingMailer):
    active_user(client, mailer, "doctor@example.org")
    response = _start(client, "doctor@example.org", "correct-horse-battery")
    assert response.status_code == 401
    assert response.json()["error"] == "invalid_credentials"


def test_the_password_step_opens_no_session(client: TestClient):
    response = _start(client)
    assert response.json()["step"] == "enroll"
    assert "access_token" not in response.cookies
    # The challenge is signed with the session key but is not a session.
    client.cookies.set("access_token", response.json()["challenge"])
    assert client.get("/api/admin/dashboard").status_code == 401


def test_first_sign_in_enrols_the_app_and_shows_recovery_codes_once(client: TestClient):
    factor = admin_login(client)
    assert len(factor.recovery_codes) == 8
    assert client.get("/api/admin/dashboard").status_code == 200
    row = sql("SELECT totp_secret, totp_enabled_at FROM users WHERE email = $1", ADMIN_EMAIL)[0]
    assert factor.secret not in row["totp_secret"]  # stored encrypted
    assert row["totp_enabled_at"] is not None
    stored = [r["code_hash"] for r in sql("SELECT code_hash FROM mfa_recovery_codes")]
    assert len(stored) == 8 and not set(factor.recovery_codes) & set(stored)

    # Next time: no enrolment, the factor cannot be replaced from the sign-in page.
    challenge = _start(client).json()
    assert challenge["step"] == "verify"
    assert client.post("/api/auth/admin/totp/setup", json={"challenge": challenge["challenge"]}).status_code == 409


def test_a_wrong_or_replayed_code_is_refused(client: TestClient):
    factor = admin_login(client)
    challenge = _start(client).json()["challenge"]
    wrong = client.post("/api/auth/admin/totp/verify", json={"challenge": challenge, "code": "000000"})
    assert wrong.status_code == 401 and wrong.json()["error"] == "invalid_mfa_code"
    # The enrolment already spent the current step's code.
    code = TOTP(factor.secret).now()
    replay = client.post("/api/auth/admin/totp/verify", json={"challenge": challenge, "code": code})
    assert replay.status_code == 401


def test_a_recovery_code_works_once(client: TestClient):
    factor = admin_login(client)
    code = factor.recovery_codes[0].lower()  # typed by hand, any case
    challenge = _start(client).json()["challenge"]
    used = client.post("/api/auth/admin/totp/verify", json={"challenge": challenge, "recoveryCode": code})
    assert used.status_code == 200
    assert client.get("/api/admin/dashboard").status_code == 200
    audit = sql("SELECT details FROM audit_log WHERE action = 'admin.recovery_code_used'")
    assert audit[0]["details"] == '{"remaining": 7}'

    challenge = _start(client).json()["challenge"]
    again = client.post("/api/auth/admin/totp/verify", json={"challenge": challenge, "recoveryCode": code})
    assert again.status_code == 401


def test_code_attempts_are_limited_per_account(client: TestClient):
    admin_login(client)
    statuses = []
    for _ in range(6):
        challenge = _start(client).json()["challenge"]  # a fresh challenge does not reset the count
        statuses.append(
            client.post("/api/auth/admin/totp/verify", json={"challenge": challenge, "code": "000000"}).status_code
        )
    assert statuses[-1] == 429


def test_an_admin_token_without_the_second_factor_is_refused(client: TestClient):
    admin = sql("SELECT id, token_version FROM users WHERE email = $1", ADMIN_EMAIL)[0]
    client.cookies.set("access_token", create_access_token(admin["id"], admin["token_version"], remember=True))
    assert client.get("/api/admin/dashboard").status_code == 401


def test_the_admin_session_is_short_and_never_remembered(client: TestClient):
    admin_login(client)
    cookie = client.cookies.jar
    (session,) = [c for c in cookie if c.name == "access_token"]
    assert session.expires is None  # browser-session cookie
    assert settings.ADMIN_SESSION_HOURS == 8


def test_a_password_change_since_the_first_step_voids_the_challenge(client: TestClient):
    admin_login(client)
    challenge = _start(client).json()["challenge"]
    sql("UPDATE users SET token_version = token_version + 1 WHERE email = $1", ADMIN_EMAIL)
    response = client.post("/api/auth/admin/totp/verify", json={"challenge": challenge, "code": "123456"})
    assert response.status_code == 401
    assert response.json()["error"] == "invalid_credentials"
