"""Neutral answers, professional addresses and single-use activation links."""

import pytest
from litestar.testing import TestClient

from tests_integration.conftest import (
    ADMIN_EMAIL,
    APPLICANT_PROFILE,
    PASSWORD,
    RecordingMailer,
    activate,
    active_user,
    approved_user,
    login,
    register,
    requested_user,
    sql,
    token_in,
)

pytestmark = pytest.mark.integration

EMAIL = "awa.diop@chu-fann.sn"


def test_known_address_gets_the_same_answer(client: TestClient, mailer: RecordingMailer):
    first = register(client, EMAIL)
    second = register(client, EMAIL.upper())  # same address, other case
    assert (first.status_code, first.json()) == (second.status_code, second.json())
    assert sql("SELECT count(*) FROM users")[0]["count"] == 2  # admin + one
    # One request, one notice: repeating the form does not flood the admins.
    assert len([to for to, _ in mailer.sent if to == ADMIN_EMAIL]) == 1


def test_an_approved_address_gets_a_fresh_activation_link(client: TestClient, mailer: RecordingMailer):
    approved_user(client, mailer, EMAIL)
    register(client, EMAIL)
    first_link, second_link = (token_in(email.text) for to, email in mailer.sent if to == EMAIL)
    assert client.post("/api/auth/verify-email", json={"token": first_link}).status_code == 422
    assert client.post("/api/auth/verify-email", json={"token": second_link}).status_code == 200


def test_known_active_address_is_told_by_email_only(client: TestClient, mailer: RecordingMailer):
    active_user(client, mailer, EMAIL)
    response = register(client, EMAIL)
    assert response.status_code == 202
    assert "existe déjà" in mailer.last_to(EMAIL).text


@pytest.mark.parametrize("email", ["awa@gmail.com", "awa.diop@chu-fann.sn"], ids=["personal", "institutional"])
def test_any_mailbox_may_ask_and_every_request_waits_for_an_admin(
    client: TestClient, mailer: RecordingMailer, email: str
):
    assert register(client, email).status_code == 202
    assert sql("SELECT status FROM users WHERE email = $1", email)[0]["status"] == "pending_review"
    assert "Nouvelle demande" in mailer.last_to(ADMIN_EMAIL).subject
    assert all(to != email for to, _ in mailer.sent)  # no activation link before the admin decides


_VALID = {**APPLICANT_PROFILE, "email": EMAIL, "password": PASSWORD, "termsAccepted": True, "noPatientDataPledge": True}


@pytest.mark.parametrize(
    "payload",
    [
        _VALID | {"password": "short"},
        _VALID | {"termsAccepted": False},
        {k: v for k, v in _VALID.items() if k != "noPatientDataPledge"},
        _VALID | {"email": "not-an-email"},
        {k: v for k, v in _VALID.items() if k != "fullName"},
        _VALID | {"profession": "student_teacher"},
        _VALID | {"organization": "  "},
    ],
    ids=[
        "short-password", "terms-refused", "pledge-missing", "bad-email",
        "name-missing", "old-profession", "blank-organization",
    ],
)
def test_invalid_requests(client: TestClient, payload: dict):
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 422
    assert response.json()["error"] == "validation_error"


def test_the_profile_is_stored_and_summarised_for_the_admin(client: TestClient, mailer: RecordingMailer):
    register(client, EMAIL)
    row = sql("SELECT id, full_name, profession, organization FROM users WHERE email = $1", EMAIL)[0]
    stored = (row["full_name"], row["profession"], row["organization"])
    assert stored == ("Awa Diop", "medical_biologist", "CHU de Fann")
    notice = mailer.last_to(ADMIN_EMAIL).text
    assert "Awa Diop" in notice and "Biologiste médical" in notice and "CHU de Fann" in notice
    assert f"admin/requests?user={row['id']}" in notice


def test_activation_link_works_once(client: TestClient, mailer: RecordingMailer):
    approved_user(client, mailer, EMAIL)
    token = mailer.token_for(EMAIL)
    assert client.post("/api/auth/verify-email", json={"token": token}).status_code == 200
    response = client.post("/api/auth/verify-email", json={"token": token})
    assert response.status_code == 422
    assert response.json()["error"] == "invalid_token"


def test_expired_activation_link(client: TestClient, mailer: RecordingMailer):
    approved_user(client, mailer, EMAIL)
    sql("UPDATE email_verification_tokens SET expires_at = now() - interval '1 second'")
    response = client.post("/api/auth/verify-email", json={"token": mailer.token_for(EMAIL)})
    assert response.json()["error"] == "invalid_token"


def test_tokens_are_stored_hashed(client: TestClient, mailer: RecordingMailer):
    approved_user(client, mailer, EMAIL)
    token = mailer.token_for(EMAIL)
    stored = sql("SELECT token_hash FROM email_verification_tokens")[0]["token_hash"]
    assert token not in stored and len(stored) == 64


def test_resend_activation_is_neutral(client: TestClient, mailer: RecordingMailer):
    approved_user(client, mailer, EMAIL)
    unknown = client.post("/api/auth/resend-verification", json={"email": "nobody@chu-fann.sn"})
    known = client.post("/api/auth/resend-verification", json={"email": EMAIL})
    assert (unknown.status_code, unknown.json()) == (known.status_code, known.json())
    assert len([to for to, _ in mailer.sent if to == EMAIL]) == 2  # approval, then the new link
    assert activate(client, mailer, EMAIL).status_code == 200


def test_a_pending_request_gets_no_link(client: TestClient, mailer: RecordingMailer):
    """Before the admin's decision there is nothing to activate: no e-mail can open the account."""
    register(client, EMAIL)
    client.post("/api/auth/resend-verification", json={"email": EMAIL})
    assert all(to != EMAIL for to, _ in mailer.sent)


def test_unknown_email_and_wrong_password_look_the_same(client: TestClient, mailer: RecordingMailer):
    requested_user(client, mailer, EMAIL)
    wrong = login(client, EMAIL, "wrong-password-123")
    unknown = login(client, "nobody@chu-fann.sn")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
