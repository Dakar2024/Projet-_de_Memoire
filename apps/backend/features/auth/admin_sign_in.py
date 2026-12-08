"""Admin sign-in in two steps: password, then a TOTP code (or a recovery code); the first time, enrolment.

The password step returns a short challenge, not a session: without the second factor nothing opens.
"""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from features.audit.service import record
from features.auth import mfa
from features.auth.email_domains import normalize_email
from features.auth.exceptions import (
    InvalidCredentialsError,
    InvalidMfaCodeError,
    MfaAlreadyEnabledError,
    MfaNotEnabledError,
)
from features.auth.helpers import (
    burn_password_check,
    create_access_token,
    create_mfa_challenge,
    decode_mfa_challenge,
    hash_password,
    password_needs_rehash,
    verify_password,
)
from features.auth.status import AccountStatus
from features.auth.tables import MfaRecoveryCode, User
from features.usage.activity import record_activity

MfaStep = Literal["enroll", "verify"]


@dataclass(frozen=True)
class Challenge:
    token: str
    step:  MfaStep


@dataclass(frozen=True)
class Enrolment:
    secret:      str
    otpauth_uri: str
    qr_code:     str


@dataclass(frozen=True)
class AdminSession:
    user:           User
    token:          str
    recovery_codes: list[str]


def _now() -> datetime:
    return datetime.now(UTC)


class AdminSignInService:
    """The only way to obtain an admin session (core/guards.py refuses admin tokens without the `mfa` claim)."""

    def __init__(self, now_fn: Callable[[], datetime] = _now) -> None:
        self._now = now_fn

    async def start(self, email: str, password: str) -> Challenge:
        """Check the password of an active admin; anything else answers like a wrong password."""
        user = await User.objects().where(User.email == normalize_email(email)).first()
        if user is None:
            await asyncio.to_thread(burn_password_check, password)
            raise InvalidCredentialsError()
        if not await asyncio.to_thread(verify_password, password, user.hashed_password):
            raise InvalidCredentialsError()
        if user.role != "admin" or AccountStatus(user.status) != AccountStatus.ACTIVE:
            raise InvalidCredentialsError()
        if password_needs_rehash(user.hashed_password):
            rehashed = await asyncio.to_thread(hash_password, password)
            await User.update({User.hashed_password: rehashed}).where(User.id == user.id).run()
        step: MfaStep = "verify" if user.totp_enabled_at is not None else "enroll"
        return Challenge(token=create_mfa_challenge(user.id, user.token_version), step=step)

    async def enrolment(self, challenge: str) -> Enrolment:
        """New secret for the authenticator app; calling again replaces it until a first code confirms it."""
        user = await self._challenged_admin(challenge)
        if user.totp_enabled_at is not None:
            raise MfaAlreadyEnabledError()
        secret = mfa.new_secret()
        await User.update({User.totp_secret: mfa.encrypt_secret(secret), User.totp_last_step: None}).where(
            User.id == user.id
        ).run()
        uri = mfa.provisioning_uri(secret, user.email)
        return Enrolment(secret=secret, otpauth_uri=uri, qr_code=mfa.qr_code_svg(uri))

    async def enable(self, challenge: str, code: str) -> AdminSession:
        """First code from the app: the factor is on, recovery codes are issued (shown once) and the session opens."""
        user = await self._challenged_admin(challenge)
        if user.totp_enabled_at is not None:
            raise MfaAlreadyEnabledError()
        if user.totp_secret is None:
            raise InvalidMfaCodeError()
        step = mfa.matching_step(mfa.decrypt_secret(user.totp_secret), code, self._now(), None)
        if step is None:
            raise InvalidMfaCodeError()
        codes = mfa.new_recovery_codes()
        async with User._meta.db.transaction():
            await User.update({User.totp_enabled_at: self._now(), User.totp_last_step: step}).where(
                User.id == user.id
            ).run()
            await MfaRecoveryCode.delete().where(MfaRecoveryCode.user == user.id).run()
            now = self._now()
            rows = [MfaRecoveryCode(user=user.id, code_hash=mfa.hash_recovery_code(c), created_at=now) for c in codes]
            await MfaRecoveryCode.insert(*rows).run()
            await record(actor_id=user.id, action="admin.mfa_enable", target_type="user", target_id=user.id)
        return await self._open_session(user, recovery_codes=codes)

    async def verify(self, challenge: str, code: str | None, recovery_code: str | None) -> AdminSession:
        """Second step of every later sign-in: a code from the app, or one recovery code (then spent)."""
        user = await self._challenged_admin(challenge)
        if user.totp_enabled_at is None or user.totp_secret is None:
            raise MfaNotEnabledError()
        if recovery_code:
            await self._spend_recovery_code(user, recovery_code)
        else:
            secret = mfa.decrypt_secret(user.totp_secret)
            step = mfa.matching_step(secret, code or "", self._now(), user.totp_last_step)
            if step is None:
                raise InvalidMfaCodeError()
            # Conditional update: two requests racing with the same code cannot both pass.
            updated = await User.update({User.totp_last_step: step}).where(
                (User.id == user.id) & ((User.totp_last_step.is_null()) | (User.totp_last_step < step))
            ).returning(User.id).run()
            if not updated:
                raise InvalidMfaCodeError()
        return await self._open_session(user, recovery_codes=[])

    async def remaining_recovery_codes(self, user_id: UUID) -> int:
        return await MfaRecoveryCode.count().where(
            (MfaRecoveryCode.user == user_id) & MfaRecoveryCode.used_at.is_null()
        ).run()

    async def _spend_recovery_code(self, user: User, recovery_code: str) -> None:
        spent = await MfaRecoveryCode.update({MfaRecoveryCode.used_at: self._now()}).where(
            (MfaRecoveryCode.user == user.id)
            & (MfaRecoveryCode.code_hash == mfa.hash_recovery_code(recovery_code))
            & MfaRecoveryCode.used_at.is_null()
        ).returning(MfaRecoveryCode.id).run()
        if not spent:
            raise InvalidMfaCodeError()
        remaining = await self.remaining_recovery_codes(user.id)
        await record(
            actor_id=user.id,
            action="admin.recovery_code_used",
            target_type="user",
            target_id=user.id,
            details={"remaining": remaining},
        )

    async def _challenged_admin(self, challenge: str) -> User:
        user_id, token_version = decode_mfa_challenge(challenge)
        user = await User.objects().where(User.id == user_id).first()
        # A password change or a suspension since the first step voids the challenge.
        if (
            user is None
            or user.role != "admin"
            or user.token_version != token_version
            or AccountStatus(user.status) != AccountStatus.ACTIVE
        ):
            raise InvalidCredentialsError()
        return user

    async def _open_session(self, user: User, *, recovery_codes: list[str]) -> AdminSession:
        await User.update({User.last_login_at: self._now()}).where(User.id == user.id).run()
        await record_activity(user.id, "login")
        token = create_access_token(user.id, user.token_version, mfa=True)
        return AdminSession(user=user, token=token, recovery_codes=recovery_codes)
