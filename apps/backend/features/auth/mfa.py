"""Second factor of the admin account: TOTP codes (RFC 6238) and single-use recovery codes.

OWASP MFA cheat sheet: "Require MFA for administrative or other high privileged users" (decision of 2026-12-08).
Pure functions: no database, the clock is a parameter.
"""

import base64
import hashlib
import hmac
import secrets
from datetime import datetime
from functools import cache

import segno
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from pyotp import random_base32
from pyotp.totp import TOTP

from core.settings import settings

# One 30 s step either side: phone clocks drift a little.
DRIFT_STEPS = 1
CODE_DIGITS = 6
RECOVERY_CODE_COUNT = 8
_RECOVERY_CODE_LENGTH = 10
# No 0/O nor 1/I/L: the codes are copied by hand from paper.
_RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_KEY_CONTEXT = b"genomica/admin-totp-secret/v1"


class UnreadableSecretError(RuntimeError):
    """The stored TOTP secret cannot be decrypted: SECRET_KEY changed since the enrolment."""


@cache
def _fernet() -> Fernet:
    # A key of its own, derived from SECRET_KEY: no new variable to manage, and the session signing key is not reused.
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=_KEY_CONTEXT).derive(settings.SECRET_KEY.encode())
    return Fernet(base64.urlsafe_b64encode(key))


def new_secret() -> str:
    return random_base32()


def encrypt_secret(secret: str) -> str:
    return _fernet().encrypt(secret.encode()).decode()


def decrypt_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        raise UnreadableSecretError("Secret TOTP illisible : SECRET_KEY a changé depuis l'activation") from None


def provisioning_uri(secret: str, email: str) -> str:
    """The `otpauth://` link the authenticator app reads from the QR code."""
    return TOTP(secret).provisioning_uri(name=email, issuer_name=settings.APP_NAME)


def qr_code_svg(uri: str) -> str:
    """QR code of the enrolment link as an SVG data URI, displayed once by the frontend."""
    return segno.make(uri, error="m").svg_data_uri(scale=5, border=2)


def matching_step(secret: str, code: str, now: datetime, after_step: int | None) -> int | None:
    """Time step matched by `code`, or None; steps up to `after_step` are refused so a code works only once."""
    candidate = code.strip().replace(" ", "")
    if len(candidate) != CODE_DIGITS or not candidate.isdigit():
        return None
    totp = TOTP(secret)
    current = totp.timecode(now)
    for step in range(current - DRIFT_STEPS, current + DRIFT_STEPS + 1):
        if after_step is not None and step <= after_step:
            continue
        if hmac.compare_digest(totp.generate_otp(step), candidate):
            return step
    return None


def new_recovery_codes() -> list[str]:
    """Codes shown once at enrolment, formatted XXXXX-XXXXX (about 49 bits each)."""
    codes = []
    for _ in range(RECOVERY_CODE_COUNT):
        raw = "".join(secrets.choice(_RECOVERY_ALPHABET) for _ in range(_RECOVERY_CODE_LENGTH))
        codes.append(f"{raw[:5]}-{raw[5:]}")
    return codes


def hash_recovery_code(code: str) -> str:
    """SHA-256 of the code without separators nor case: enough for random codes behind a rate limit."""
    normalized = "".join(char for char in code.upper() if char.isalnum())
    return hashlib.sha256(normalized.encode()).hexdigest()
