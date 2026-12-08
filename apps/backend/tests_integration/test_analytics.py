"""MODELISATION_BACKEND.md § 4.4 through the real app, the Gold replaced by local Delta tables."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from litestar.testing import TestClient

from features.analytics.lake import GoldCache
from features.analytics.testing import ARCHIVE, write_gold
from tests_integration.conftest import RecordingMailer, active_user, admin_login

pytestmark = pytest.mark.integration

EMAIL = "awa.diop@chu-fann.sn"


@pytest.fixture
def gold_client(client: TestClient, tmp_path: Path) -> Iterator[TestClient]:
    real = client.app.state.gold
    client.app.state.gold = GoldCache(write_gold(tmp_path), ttl_s=3600)
    yield client
    client.app.state.gold = real


def test_panels_are_public(gold_client: TestClient):
    response = gold_client.get("/api/panels")
    assert response.status_code == 200
    body = response.json()
    assert (body["archive"], body["variantCount"]) == (ARCHIVE, 7)
    assert [panel["id"] for panel in body["panels"]] == ["brca", "sickle"]


def test_figures_need_a_session(gold_client: TestClient):
    assert gold_client.get("/api/analytics/overview").status_code == 401


def test_a_user_reads_every_screen(gold_client: TestClient, mailer: RecordingMailer):
    active_user(gold_client, mailer, EMAIL)
    for route in ("overview", "genes", "review-status", "variant-types", "diseases", "reclassifications"):
        assert gold_client.get(f"/api/analytics/{route}", params={"panel": "breast_cancer"}).status_code == 200
    latest = gold_client.get("/api/analytics/reclassifications").json()["latest"][0]
    assert latest["from"] == "B" and "from_class" not in latest
    assert gold_client.get("/api/analytics/genes/BRCA1").json()["panel"] == "breast_cancer"


def test_the_admin_reads_them_too(gold_client: TestClient):
    admin_login(gold_client)
    assert gold_client.get("/api/analytics/overview").json()["total_variants"] == 7


def test_bad_filters_are_refused(gold_client: TestClient, mailer: RecordingMailer):
    active_user(gold_client, mailer, EMAIL)
    assert gold_client.get("/api/analytics/overview", params={"panel": "lung"}).status_code == 422
    assert gold_client.get("/api/analytics/overview", params={"archive": "2026-10"}).status_code == 404
    assert gold_client.get("/api/analytics/overview", params={"archive": "../x"}).status_code == 422
    assert gold_client.get("/api/analytics/genes/EGFR").status_code == 404
