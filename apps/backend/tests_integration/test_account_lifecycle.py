"""MODELISATION_BACKEND.md § 4.1 end to end: request, review, activation link, profile."""

import pytest
from litestar.testing import TestClient

from tests_integration.conftest import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    RecordingMailer,
    activate,
    active_user,
    login,
    register,
    requested_user,
    set_registration,
    sql,
)

pytestmark = pytest.mark.integration

EMAIL = "awa.diop@chu-fann.sn"


def test_from_request_to_active_account(client: TestClient, mailer: RecordingMailer):
    assert register(client, EMAIL).status_code == 202
    row = sql("SELECT status, terms_accepted_at, no_patient_data_pledge_at FROM users WHERE email = $1", EMAIL)[0]
    assert row["status"] == "pending_review"
    assert row["terms_accepted_at"] and row["no_patient_data_pledge_at"]

    # The request reaches the admin at once, with the applicant's address and a link to the validation page.
    notice = mailer.last_to(ADMIN_EMAIL)
    assert "Nouvelle demande" in notice.subject
    assert EMAIL in notice.text and "/admin/requests" in notice.text
    assert all(to != EMAIL for to, _ in mailer.sent)  # nothing to click for the applicant yet
    assert login(client, EMAIL).json()["error"] == "account_pending_review"

    assert login(client, ADMIN_EMAIL, ADMIN_PASSWORD).status_code == 200
    requests = client.get("/api/admin/requests").json()
    assert [(r["email"], r["fullName"], r["organization"]) for r in requests] == [(EMAIL, "", None)]
    assert client.post(f"/api/admin/requests/{requests[0]['id']}/approve").json()["status"] == "pending_activation"
    approval = mailer.last_to(EMAIL)
    assert "Compte validé" in approval.subject and "/verify-email?token=" in approval.text

    # Approved but not yet activated: whoever typed this address cannot sign in without the mailbox.
    assert login(client, EMAIL).json()["error"] == "account_pending_activation"
    assert activate(client, mailer, EMAIL).json() == {"status": "active"}
    assert activate(client, mailer, EMAIL).status_code == 422  # the link works once

    response = login(client, EMAIL)
    assert response.status_code == 200
    assert response.json() | {"id": None} == {
        "id": None,
        "email": EMAIL,
        "fullName": "",
        "role": "user",
        "status": "active",
        "profession": None,
        "organization": None,
    }
    # The sign-up form asks only for e-mail and password: the user completes the profile once approved.
    profile = client.patch(
        "/api/auth/me", json={"fullName": "Awa Diop", "profession": "medical_biologist", "organization": "CHU Fann"}
    ).json()
    assert (profile["fullName"], profile["profession"], profile["organization"]) == (
        "Awa Diop",
        "medical_biologist",
        "CHU Fann",
    )

    # MODELISATION § 7.1: every transition is journaled, with its actor.
    audit = sql(
        "SELECT a.action, u.email AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor "
        "WHERE a.target_type = 'user' ORDER BY a.created_at"
    )
    assert [(r["action"], r["actor"]) for r in audit] == [
        ("user.register", None),
        ("user.approve", ADMIN_EMAIL),
        ("user.activate", EMAIL),
    ]


def test_rejection_with_reason(client: TestClient, mailer: RecordingMailer):
    requested_user(client, mailer, EMAIL)
    user_id = sql("SELECT id FROM users WHERE email = $1", EMAIL)[0]["id"]
    login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    response = client.post(f"/api/admin/requests/{user_id}/reject", json={"reason": "Usage hors périmètre"})
    assert response.json()["status"] == "rejected"
    assert "Usage hors périmètre" in mailer.last_to(EMAIL).text
    assert login(client, EMAIL).json()["error"] == "account_rejected"
    # The journal records that a reason was given, not the reason itself.
    details = sql("SELECT details FROM audit_log WHERE action = 'user.reject'")[0]["details"]
    assert details == '{"with_reason": true}'


def test_a_decision_applies_once(client: TestClient, mailer: RecordingMailer):
    requested_user(client, mailer, EMAIL)
    user_id = sql("SELECT id FROM users WHERE email = $1", EMAIL)[0]["id"]
    login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    assert client.post(f"/api/admin/requests/{user_id}/approve").status_code == 200
    response = client.post(f"/api/admin/requests/{user_id}/reject", json={})
    assert response.status_code == 409
    assert response.json()["error"] == "invalid_transition"


def test_open_domains_activates_listed_domains(client: TestClient, mailer: RecordingMailer):
    set_registration("open_domains", ["chu-fann.sn"])
    assert register(client, EMAIL).status_code == 202
    assert all(to != ADMIN_EMAIL for to, _ in mailer.sent)  # no review: the activation link comes at once
    assert activate(client, mailer, EMAIL).json() == {"status": "active"}
    assert login(client, EMAIL).status_code == 200


def test_open_domains_sends_other_domains_to_review(client: TestClient, mailer: RecordingMailer):
    set_registration("open_domains", ["aphp.fr"])
    assert register(client, EMAIL).status_code == 202
    assert sql("SELECT status FROM users WHERE email = $1", EMAIL)[0]["status"] == "pending_review"
    assert "Nouvelle demande" in mailer.last_to(ADMIN_EMAIL).subject


def test_invite_only_closes_registration(client: TestClient, mailer: RecordingMailer):
    set_registration("invite_only")
    response = register(client, EMAIL)
    assert response.status_code == 403
    assert response.json()["error"] == "registration_closed"
    assert mailer.sent == []


def test_admin_routes_need_an_admin(client: TestClient, mailer: RecordingMailer):
    client.cookies.clear()
    assert client.get("/api/admin/requests").status_code == 401
    active_user(client, mailer, EMAIL)
    assert client.get("/api/admin/requests").status_code == 403
