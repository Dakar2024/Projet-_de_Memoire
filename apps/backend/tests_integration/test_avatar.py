"""Profile picture: chosen by the user only, stored re-encoded, visible to the admin."""

import base64
import io

import pytest
from litestar.testing import TestClient
from PIL import Image

from tests_integration.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, RecordingMailer, active_user, login, sql

pytestmark = pytest.mark.integration

EMAIL = "awa.diop@chu-fann.sn"


def _photo_data_url() -> str:
    buffer = io.BytesIO()
    Image.new("RGB", (800, 600), "teal").save(buffer, format="JPEG")
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()


def test_the_user_sets_a_preset_then_a_photo_and_the_admin_sees_it(client: TestClient, mailer: RecordingMailer):
    active_user(client, mailer, EMAIL)
    assert client.get("/api/auth/me/avatar").json() == {"avatar": None}

    assert client.put("/api/auth/me/avatar", json={"preset": "dna"}).json() == {"avatar": "dna"}
    photo = client.put("/api/auth/me/avatar", json={"image": _photo_data_url()}).json()["avatar"]
    assert photo.startswith("data:image/webp;base64,")
    assert client.get("/api/auth/me/avatar").json() == {"avatar": photo}
    # A new choice replaces the old one: only the photo is kept.
    row = sql("SELECT avatar_preset, length(avatar_image) AS size FROM users WHERE email = $1", EMAIL)[0]
    assert row["avatar_preset"] is None and 0 < row["size"] < 100_000

    user_id = sql("SELECT id FROM users WHERE email = $1", EMAIL)[0]["id"]
    login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    assert client.get(f"/api/admin/users/{user_id}").json()["avatar"] == photo

    login(client, EMAIL)
    assert client.delete("/api/auth/me/avatar").json() == {"avatar": None}
    assert client.get("/api/auth/me/avatar").json() == {"avatar": None}


@pytest.mark.parametrize(
    ("payload", "error"),
    [
        ({"image": "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="}, "invalid_image"),
        ({"image": "data:image/png;base64,bm90IGFuIGltYWdl"}, "invalid_image"),
        ({"preset": "dna", "image": "data:image/png;base64,AAAA"}, "validation_error"),
        ({}, "validation_error"),
        ({"preset": "<script>"}, "validation_error"),
    ],
    ids=["svg", "not-an-image", "both", "none", "bad-preset"],
)
def test_invalid_avatars_are_refused(client: TestClient, mailer: RecordingMailer, payload: dict, error: str):
    active_user(client, mailer, EMAIL)
    response = client.put("/api/auth/me/avatar", json=payload)
    assert (response.status_code, response.json()["error"]) == (422, error)


def test_the_avatar_needs_a_session(client: TestClient):
    client.cookies.clear()
    assert client.get("/api/auth/me/avatar").status_code == 401
    assert client.put("/api/auth/me/avatar", json={"preset": "dna"}).status_code == 401
