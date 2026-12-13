from datetime import timedelta
from uuid import UUID

import pytest

from tests_integration.conftest import (
    ADMIN_EMAIL,
    active_user,
    admin_login,
    login,
    register,
    sql,
)

pytestmark = pytest.mark.integration


def _admin_login(client) -> UUID:
    admin_login(client)
    return sql("SELECT id FROM users WHERE email = $1", ADMIN_EMAIL)[0]["id"]


def test_admin_routes_require_active_admin(client, mailer):
    assert client.get("/api/admin/dashboard").status_code == 401

    active_user(client, mailer, "doctor@example.org")
    response = client.get("/api/admin/dashboard")
    assert response.status_code == 403


def test_admin_query_and_body_validation(client):
    _admin_login(client)

    assert client.get("/api/admin/dashboard?days=14").status_code == 422
    assert client.get("/api/admin/dashboard?days=1").status_code == 200
    assert client.get("/api/admin/users?status=unknown").status_code == 422
    assert client.get("/api/admin/users?limit=101").status_code == 422
    user_id = sql("SELECT id FROM users WHERE email = $1", ADMIN_EMAIL)[0]["id"]
    assert client.patch(f"/api/admin/users/{user_id}", json={"dailyQuotaOverride": -1}).status_code == 422
    assert client.patch("/api/admin/settings", json={"defaultDailyQuota": -1}).status_code == 422


def test_settings_edits_are_audited_without_values_or_pii(client):
    _admin_login(client)

    response = client.patch(
        "/api/admin/settings",
        json={"monthlyBudgetUsd": 75, "defaultDailyQuota": 42},
    )
    assert response.status_code == 200
    assert response.json()["monthlyBudgetUsd"] == 75
    assert "bannerMessage" not in response.json()
    assert response.json()["defaultDailyQuota"] == 42
    assert "updatedAt" in response.json()
    assert "updatedBy" in response.json()

    audit_response = client.get("/api/admin/audit")
    entry = next(item for item in audit_response.json()["items"] if item["action"] == "settings.update")
    assert entry["actorEmail"] == ADMIN_EMAIL
    assert entry["details"] == {"fields": ["default_daily_quota", "monthly_budget_usd"]}
    assert "75" not in str(entry["details"])


def test_analytics_aggregates_usage_events_only(client):
    _admin_login(client)
    sql(
        "INSERT INTO usage_events (id, http_status, cost_usd, model, latency_ms, created_at) "
        "VALUES (gen_random_uuid(), 200, 0.001, 'model-a', 100, NOW()), "
        "(gen_random_uuid(), 502, 0.002, 'model-a', 300, NOW())"
    )

    response = client.get("/api/admin/analytics?days=7")
    assert response.status_code == 200
    result = response.json()
    assert result["periodDays"] == 7
    assert result["requests"] == 2
    assert result["successRate"] == 0.5
    assert result["averageLatencyMs"] == 200
    assert result["totalCostUsd"] == pytest.approx(0.003)
    assert result["byModel"] == [
        {"model": "model-a", "requests": 2, "costUsd": 0.003, "averageLatencyMs": 200}
    ]
    assert "content" not in str(result).lower()


def test_activity_counts_logins_questions_and_sessions(client, mailer):
    active_user(client, mailer, "doctor@chu-fann.sn")  # one sign-in
    user_id = sql("SELECT id FROM users WHERE email = $1", "doctor@chu-fann.sn")[0]["id"]
    sql(
        "INSERT INTO user_activity (id, \"user\", event_type, occurred_at) "
        "VALUES (gen_random_uuid(), $1, 'logout', NOW()), "
        "(gen_random_uuid(), $1, 'question', NOW())",
        user_id,
    )
    _admin_login(client)  # the admin's own sign-in is not user activity

    response = client.get("/api/admin/activity?days=30")
    assert response.status_code == 200
    result = response.json()
    assert set(result["summary"]) == {
        "totalEvents",
        "loginCount",
        "questionCount",
        "sessionCount",
        "activeUsers",
        "inactiveUsers",
        "questioningUsers",
        "medianSessionMinutes",
    }
    assert result["summary"]["loginCount"] == 1
    assert result["summary"]["questionCount"] == 1
    assert result["summary"]["sessionCount"] == 1
    assert {"login", "logout", "question"} <= {item["eventType"] for item in result["items"]}
    assert result["summary"]["activeUsers"] >= 1
    assert "inactiveUsers" in result


def test_dashboard_and_audit_share_the_audit_entry_shape(client):
    _admin_login(client)
    sql(
        "INSERT INTO audit_log (id, actor, action, target_type, target_id, details, created_at) "
        "VALUES (gen_random_uuid(), (SELECT id FROM users WHERE email = $1), "
        "'test.action', 'test', 'target', '{}'::jsonb, NOW())",
        ADMIN_EMAIL,
    )

    dashboard = client.get("/api/admin/dashboard").json()
    audit_page = client.get("/api/admin/audit").json()
    expected = {"id", "actorId", "actorEmail", "action", "targetType", "targetId", "details", "createdAt"}
    assert set(dashboard["recentActivities"][0]) == expected
    assert set(audit_page["items"][0]) == expected
    assert "recentPlatformActivity" in dashboard


def test_inactive_accounts_are_identified_in_user_and_activity_views(client, mailer):
    email = "inactive@example.org"
    active_user(client, mailer, email)
    user_id = sql("SELECT id FROM users WHERE email = $1", email)[0]["id"]
    sql("UPDATE users SET last_login_at = NOW() - interval '31 days' WHERE id = $1", user_id)
    _admin_login(client)

    users = client.get("/api/admin/users?status=inactive").json()
    account = next(item for item in users["items"] if item["id"] == str(user_id))
    assert account["status"] == "inactive"

    activity = client.get("/api/admin/activity?days=30").json()
    inactive = next(item for item in activity["inactiveUsers"] if item["id"] == str(user_id))
    assert inactive["email"] == email
    assert inactive["status"] == "inactive"


def test_admin_can_update_suspend_reactivate_and_delete_users(client, mailer):
    email = "managed@example.org"
    active_user(client, mailer, email)
    user_id = sql("SELECT id FROM users WHERE email = $1", email)[0]["id"]
    admin_id = _admin_login(client)

    updated = client.patch(f"/api/admin/users/{user_id}", json={"dailyQuotaOverride": 12})
    assert updated.status_code == 200
    assert updated.json()["dailyQuotaOverride"] == 12
    # Identity belongs to the user: the admin's form cannot rewrite name, profession or institution.
    assert client.patch(f"/api/admin/users/{user_id}", json={"fullName": "Renamed"}).status_code == 422

    assert client.post(f"/api/admin/users/{user_id}/suspend").status_code == 200
    assert client.post(f"/api/admin/users/{user_id}/activate").status_code == 200
    assert client.delete(f"/api/admin/users/{user_id}").status_code == 204
    assert sql("SELECT count(*) FROM users WHERE id = $1", user_id)[0]["count"] == 0
    actions = {
        row["action"]
        for row in sql("SELECT action FROM audit_log WHERE actor = $1", admin_id)
    }
    assert {"user.update", "user.suspend", "user.reactivate", "user.erase"} <= actions


def test_admin_sees_the_exact_step_of_a_waiting_account(client, mailer):
    email = "tester@gmail.com"
    assert register(client, email).status_code == 202
    user_id = sql("SELECT id FROM users WHERE email = $1", email)[0]["id"]
    _admin_login(client)

    waiting = client.get("/api/admin/users?status=pending").json()["items"]
    listed = next(item for item in waiting if item["email"] == email)
    assert (listed["status"], listed["accountStatus"]) == ("pending", "pending_review")
    assert any(item["email"] == email for item in client.get("/api/admin/requests").json())
    # Approved: still "pending" for the admin, until the user clicks the activation link.
    assert client.post(f"/api/admin/requests/{user_id}/approve").status_code == 200
    assert client.get(f"/api/admin/users/{user_id}").json()["accountStatus"] == "pending_activation"


def test_an_admin_cannot_suspend_or_delete_their_own_account_even_with_another_admin(client):
    admin_id = _admin_login(client)
    # A second active admin: the last-admin rule no longer applies, the self rule must.
    sql(
        "INSERT INTO users (id, email, hashed_password, role, status, full_name, created_at) "
        "VALUES (gen_random_uuid(), 'second.admin@example.org', 'x', 'admin', 'active', 'Second', NOW())"
    )

    assert client.post(f"/api/admin/users/{admin_id}/suspend").status_code == 403
    assert client.delete(f"/api/admin/users/{admin_id}").status_code == 403
    assert sql("SELECT status FROM users WHERE id = $1", admin_id)[0]["status"] == "active"


def test_last_active_admin_cannot_be_suspended_or_deleted(client):
    admin_id = _admin_login(client)

    # Refused as a self-action first; the last-admin rule stays behind it as a second lock.
    assert client.post(f"/api/admin/users/{admin_id}/suspend").status_code == 403
    assert client.delete(f"/api/admin/users/{admin_id}").status_code == 403
    row = sql("SELECT status FROM users WHERE id = $1", admin_id)[0]
    assert row["status"] == "active"



def test_the_admin_is_a_system_account_outside_user_lists_and_counts(client, mailer):
    active_user(client, mailer, "doctor@chu-fann.sn")
    _admin_login(client)

    listed = [item["email"] for item in client.get("/api/admin/users").json()["items"]]
    assert listed == ["doctor@chu-fann.sn"]
    counts = client.get("/api/admin/dashboard?days=1").json()["users"]
    assert counts["total"] == 1
    activity = client.get("/api/admin/activity?days=1").json()
    assert all(item["email"] != ADMIN_EMAIL for item in activity["items"])


def test_presence_follows_requests_and_sign_out(client, mailer):
    email = "doctor@chu-fann.sn"
    active_user(client, mailer, email)  # left signed in
    assert client.get("/api/auth/me").status_code == 200  # an authenticated request marks the user online
    _admin_login(client)

    online = client.get("/api/admin/users?status=online").json()["items"]
    assert [(item["email"], item["online"]) for item in online] == [(email, True)]
    counts = client.get("/api/admin/dashboard?days=1").json()["users"]
    assert (counts["online"], counts["offline"]) == (1, 0)

    sql("UPDATE users SET last_seen_at = NOW() - INTERVAL '6 minutes' WHERE email = $1", email)
    assert client.get("/api/admin/users?status=online").json()["items"] == []

    assert login(client, email).status_code == 200
    assert client.delete("/api/auth/logout").status_code == 200
    assert sql("SELECT last_seen_at FROM users WHERE email = $1", email)[0]["last_seen_at"] is None
    _admin_login(client)
    offline = client.get("/api/admin/users?status=offline").json()["items"]
    assert [(item["email"], item["online"], item["lastActivityAt"] is not None) for item in offline] == [
        (email, False, True)
    ]


def test_the_journal_can_be_read_for_one_user(client, mailer):
    """History tab of a user page: only the entries about that account, newest first."""
    register(client, "awa.diop@chu-fann.sn")
    register(client, "m.sow@ucad.edu.sn")
    user_id = sql("SELECT id FROM users WHERE email = $1", "awa.diop@chu-fann.sn")[0]["id"]
    _admin_login(client)
    assert client.post(f"/api/admin/requests/{user_id}/approve").status_code == 200

    page = client.get(f"/api/admin/audit?target={user_id}").json()
    assert [item["action"] for item in page["items"]] == ["user.approve", "user.register"]
    assert page["total"] == 2
    assert client.get("/api/admin/audit?target=not-a-uuid").status_code == 422


def _events(user_id, *events: tuple[str, timedelta]) -> None:
    """Inserts (event_type, time ago) activity rows for one user."""
    for event_type, ago in events:
        sql(
            'INSERT INTO user_activity (id, "user", event_type, occurred_at) '
            "VALUES (gen_random_uuid(), $1, $2, NOW() - $3::interval)",
            user_id,
            event_type,
            ago,
        )


def test_sessions_run_from_one_sign_in_to_the_next(client, mailer):
    active_user(client, mailer, "doctor@chu-fann.sn")  # one sign-in, just now
    user_id = sql("SELECT id FROM users WHERE email = $1", "doctor@chu-fann.sn")[0]["id"]
    sql("DELETE FROM user_activity WHERE \"user\" = $1", user_id)
    _events(
        user_id,
        ("login", timedelta(hours=3)),
        ("question", timedelta(minutes=170)),
        ("question", timedelta(minutes=160)),
        ("logout", timedelta(minutes=150)),
        ("login", timedelta(hours=1)),
    )
    _admin_login(client)

    result = client.get("/api/admin/activity?days=7").json()
    sessions = result["sessions"]
    assert [(s["questions"], s["durationMinutes"]) for s in sessions] == [(0, None), (2, 30.0)]
    assert result["summary"]["medianSessionMinutes"] == 30.0
    assert result["summary"]["questioningUsers"] == 1
    assert sum(cell["questions"] for cell in result["heatmap"]) == 2
    assert all(1 <= cell["weekday"] <= 7 and 0 <= cell["hour"] <= 23 for cell in result["heatmap"])

    listed = client.get("/api/admin/users").json()["items"]
    assert [(u["email"], u["recentQuestionCount"]) for u in listed] == [("doctor@chu-fann.sn", 2)]


def test_presence_series_counts_distinct_users_per_slot(client, mailer):
    active_user(client, mailer, "doctor@chu-fann.sn")
    user_id = sql("SELECT id FROM users WHERE email = $1", "doctor@chu-fann.sn")[0]["id"]
    _events(user_id, ("question", timedelta(minutes=1)), ("question", timedelta(minutes=2)))
    _admin_login(client)  # the admin's own sign-in is never counted

    day = client.get("/api/admin/presence?period=day").json()
    assert day["period"] == "day" and len(day["points"]) == 24
    assert day["points"][-1]["users"] == 1
    assert len(client.get("/api/admin/presence?period=month").json()["points"]) == 30
    assert client.get("/api/admin/presence?period=year").status_code == 422


def test_dashboard_counts_users_by_profession(client, mailer):
    active_user(client, mailer, "doctor@chu-fann.sn")
    register(client, "student@ucad.edu.sn")
    # Accounts created before the sign-up asked for a profession have none.
    sql("UPDATE users SET profession = NULL WHERE email = $1", "student@ucad.edu.sn")
    _admin_login(client)

    professions = client.get("/api/admin/dashboard?days=1").json()["professions"]
    assert {(p["profession"], p["count"]) for p in professions} == {("medical_biologist", 1), (None, 1)}
