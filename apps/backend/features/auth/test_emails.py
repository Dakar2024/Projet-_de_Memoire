from urllib.parse import parse_qs, urlparse

import pytest

from core.settings import settings
from features.auth import emails


def _links(email: emails.Email) -> list[str]:
    return [word for word in email.text.split() if word.startswith("http")]


def _access_request(**overrides: str) -> emails.Email:
    fields = {
        "user_id": "00000000-0000-4000-8000-000000000001",
        "full_name": "Awa Ndiaye",
        "email": "awa@ucad.sn",
        "profession": "student",
        "organization": "UCAD",
    } | overrides
    return emails.access_request_email(**fields)


def test_the_approval_link_activates_the_account_on_the_frontend():
    (link,) = _links(emails.approved_email("tok-123"))
    url = urlparse(link)
    assert link.startswith(settings.FRONTEND_URL)
    assert url.path == "/fr/verify-email"
    assert parse_qs(url.query) == {"token": ["tok-123"]}


def test_reset_link_points_to_the_frontend():
    (link,) = _links(emails.reset_password_email("tok-456"))
    assert urlparse(link).path == "/fr/reset-password"


@pytest.mark.parametrize(
    "email",
    [
        emails.already_registered_email(),
        _access_request(),
        emails.approved_email("t"),
        emails.rejected_email("Usage hors périmètre"),
        emails.rejected_email(None),
        emails.reset_password_email("t"),
    ],
)
def test_every_email_has_text_html_and_app_name(email: emails.Email):
    assert settings.APP_NAME in email.subject
    assert email.text.strip()
    assert email.html.startswith("<!DOCTYPE html>")


def test_html_is_escaped():
    email = emails.rejected_email("<script>alert(1)</script>")
    assert "<script>" not in email.html
    assert "&lt;script&gt;" in email.html


def test_logo_is_embedded_inline():
    from email import message_from_bytes, policy

    from core.mail import LOGO_CID, build_message

    email = emails.approved_email("t")
    assert f'src="cid:{LOGO_CID}"' in email.html
    raw = build_message(to="a@aphp.fr", subject=email.subject, text=email.text, html=email.html).as_bytes()
    parts = {part.get_content_type(): part for part in message_from_bytes(raw, policy=policy.default).walk()}
    assert {"multipart/alternative", "multipart/related", "text/plain", "text/html", "image/png"} <= set(parts)
    assert parts["image/png"]["Content-ID"] == f"<{LOGO_CID}>"
    assert parts["image/png"].get_content_disposition() == "inline"  # part of the body, not an attachment
    assert parts["image/png"].get_content().startswith(b"\x89PNG")


def test_access_request_summarises_the_applicant():
    email = _access_request()
    for expected in ("Awa Ndiaye", "awa@ucad.sn", "Étudiant", "UCAD"):
        assert expected in email.text
        assert expected in email.html


def test_access_request_button_opens_this_request():
    (link,) = _links(_access_request())
    parsed = urlparse(link)
    assert parsed.path == "/fr/admin/requests"
    assert parsed.query == "user=00000000-0000-4000-8000-000000000001"


def test_access_request_escapes_the_applicant_name():
    email = _access_request(full_name="<img src=x onerror=alert(1)>")
    assert "<img src=x" not in email.html
    assert "&lt;img src=x" in email.html
