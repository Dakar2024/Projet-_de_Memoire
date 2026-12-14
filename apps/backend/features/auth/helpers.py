from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import cache
from typing import cast
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from core.exceptions import UnauthorizedError
from core.settings import settings
from features.auth.schemas import Profession, Role, UserResponse
from features.auth.status import AccountStatus
from features.auth.tables import User

_ph = PasswordHasher()

_ALGORITHM = "HS256"


def normalize_email(email: str) -> str:
    """Addresses are stored and compared lower-case, without surrounding spaces."""
    return email.strip().lower()


def hash_password(plain: str) -> str:
    return _ph.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, plain)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_needs_rehash(hashed: str) -> bool:
    return _ph.check_needs_rehash(hashed)


@cache
def _dummy_hash() -> str:
    return _ph.hash("placeholder-password-for-timing")


def burn_password_check(plain: str) -> None:
    """Spend the time of a real check, so an unknown e-mail answers as slowly as a wrong password."""
    verify_password(plain, _dummy_hash())


# ── Session token ─────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class SessionClaims:
    user_id:       UUID
    token_version: int
    remember:      bool
    # Signed in through the admin page with the second factor; required for any admin session.
    mfa:           bool = False


_MFA_CHALLENGE = "admin-mfa-challenge"


def session_lifetime(remember: bool, *, admin: bool = False) -> timedelta:
    if admin:
        return timedelta(hours=settings.ADMIN_SESSION_HOURS)
    if remember:
        return timedelta(days=settings.SESSION_REMEMBER_DAYS)
    return timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)


def create_access_token(user_id: UUID, token_version: int, *, remember: bool = False, mfa: bool = False) -> str:
    # Neither role nor status in the token: both are read from the database on every request,
    # so a suspension or a role change applies at once.
    payload = {
        "sub": str(user_id),
        "tv": token_version,
        "rm": remember,  # to reissue a token of the same lifetime after a password change
        "mfa": mfa,
        "exp": datetime.now(UTC) + session_lifetime(remember, admin=mfa),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=_ALGORITHM)


def decode_token(token: str) -> SessionClaims:
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[_ALGORITHM], options={"require": ["sub", "tv", "exp"]}
        )
        # A challenge is not a session, even though it is signed with the same key.
        if payload.get("typ") == _MFA_CHALLENGE:
            raise ValueError("challenge token")
        return SessionClaims(
            user_id=UUID(payload["sub"]),
            token_version=int(payload["tv"]),
            remember=bool(payload.get("rm", False)),
            mfa=payload.get("mfa") is True,
        )
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise UnauthorizedError("Session invalide ou expirée") from None


def create_mfa_challenge(user_id: UUID, token_version: int) -> str:
    """Proof that the admin password was right, valid a few minutes: it opens no session, only the code step."""
    payload = {
        "sub": str(user_id),
        "tv": token_version,
        "typ": _MFA_CHALLENGE,
        "exp": datetime.now(UTC) + timedelta(minutes=settings.ADMIN_MFA_CHALLENGE_MINUTES),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=_ALGORITHM)


def decode_mfa_challenge(challenge: str) -> tuple[UUID, int]:
    try:
        payload = jwt.decode(
            challenge, settings.SECRET_KEY, algorithms=[_ALGORITHM], options={"require": ["sub", "tv", "exp", "typ"]}
        )
        if payload["typ"] != _MFA_CHALLENGE:
            raise ValueError("not a challenge")
        return UUID(payload["sub"]), int(payload["tv"])
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise UnauthorizedError("Étape expirée : reconnectez-vous.") from None


def user_to_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=cast(Role, user.role),
        status=AccountStatus(user.status),
        profession=cast(Profession | None, user.profession),
        organization=user.organization,
    )
