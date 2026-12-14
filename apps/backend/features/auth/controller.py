from collections.abc import Callable

from litestar import Controller, Request, Response, delete, get, patch, post, put
from litestar.datastructures import Cookie
from litestar.di import NamedDependency, Provide
from litestar.params import JSONBody
from litestar.status_codes import HTTP_200_OK, HTTP_202_ACCEPTED

from core.exceptions import UnauthorizedError
from core.guards import (
    COOKIE_NAME,
    active_user_guard,
    provide_current_user,
    session_guard,
)
from core.redis import redis_client
from core.security import Limit, RateLimiter, RedisCounter, client_ip
from core.settings import settings
from features.auth.admin_sign_in import AdminSession, AdminSignInService
from features.auth.emails import Mailer
from features.auth.helpers import decode_mfa_challenge, decode_token, session_lifetime, user_to_response
from features.auth.presence import mark_signed_out
from features.auth.schemas import (
    AdminChallengeResponse,
    AdminCodeRequest,
    AdminEnrolmentResponse,
    AdminSessionResponse,
    AvatarRequest,
    AvatarResponse,
    ChallengeRequest,
    ChangePasswordRequest,
    DeleteAccountRequest,
    EmailRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    TokenRequest,
    UpdateProfileRequest,
    UserResponse,
    VerifyEmailResponse,
)
from features.auth.service import AuthService
from features.auth.status import LOGIN_STATUSES, AccountStatus
from features.auth.tables import User
from features.auth.tasks import HueyMailer
from features.usage.activity import record_activity

# (hits, window): per address against guessing one account, per IP against spraying many.
LOGIN_BY_EMAIL    = Limit("login-email", 10, 15 * 60)
LOGIN_BY_IP       = Limit("login-ip", 50, 15 * 60)
REGISTER_BY_EMAIL = Limit("register-email", 3, 60 * 60)
REGISTER_BY_IP    = Limit("register-ip", 10, 60 * 60)
MAIL_BY_EMAIL     = Limit("mail-email", 3, 60 * 60)  # forgot-password, resend-verification
MAIL_BY_IP        = Limit("mail-ip", 20, 60 * 60)
TOKEN_BY_IP       = Limit("token-ip", 30, 60 * 60)   # verify-email, reset-password
AVATAR_BY_USER    = Limit("avatar-user", 20, 60 * 60)
ADMIN_LOGIN_BY_IP = Limit("admin-login-ip", 10, 15 * 60)
# Six digits are 10^6 guesses: a handful of tries per account and per address keeps the odds negligible.
MFA_BY_ACCOUNT    = Limit("admin-mfa-account", 5, 5 * 60)
MFA_BY_IP         = Limit("admin-mfa-ip", 20, 15 * 60)  # each photo is decoded and re-encoded: CPU bound

NEUTRAL_REGISTER = "Si cette adresse peut ouvrir un compte, un e-mail vient de lui être envoyé."
NEUTRAL_MAIL     = "Si un compte correspond à cette adresse, un e-mail vient de lui être envoyé."


# Module-level so the integration tests can swap in a mailer that records instead of sending.
mailer_factory: Callable[[], Mailer] = HueyMailer


def provide_auth_service() -> AuthService:
    return AuthService(mailer=mailer_factory())


def provide_rate_limiter() -> RateLimiter:
    return RateLimiter(RedisCounter(redis_client))


def session_cookie(token: str, *, remember: bool) -> Cookie:
    # No max_age without "remember me": a session cookie, dropped when the browser closes.
    max_age = int(session_lifetime(True).total_seconds()) if remember else None
    return Cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.APP_ENV == "production",
        samesite="lax",
        max_age=max_age,
        path="/",
    )


def cleared_cookie() -> Cookie:
    return Cookie(
        key=COOKIE_NAME,
        value="",
        httponly=True,
        secure=settings.APP_ENV == "production",
        samesite="lax",
        max_age=0,
        path="/",
    )


_DEPENDENCIES = {
    "auth_service": Provide(provide_auth_service, sync_to_thread=False),
    "rate_limiter": Provide(provide_rate_limiter, sync_to_thread=False),
    "current_user": Provide(provide_current_user),
}


class AuthController(Controller):
    path = "/auth"
    tags = ["Auth"]
    dependencies = _DEPENDENCIES

    @post("/register", status_code=HTTP_202_ACCEPTED)
    async def register(
        self,
        request: Request,
        data: JSONBody[RegisterRequest],
        auth_service: NamedDependency[AuthService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> MessageResponse:
        await rate_limiter.enforce(REGISTER_BY_IP, client_ip(request))
        await rate_limiter.enforce(REGISTER_BY_EMAIL, data.email)
        await auth_service.register(data)
        return MessageResponse(message=NEUTRAL_REGISTER)

    @post("/verify-email", status_code=HTTP_200_OK)
    async def verify_email(
        self,
        request: Request,
        data: JSONBody[TokenRequest],
        auth_service: NamedDependency[AuthService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> VerifyEmailResponse:
        await rate_limiter.enforce(TOKEN_BY_IP, client_ip(request))
        await auth_service.activate(data.token)
        return VerifyEmailResponse()

    @post("/resend-verification", status_code=HTTP_202_ACCEPTED)
    async def resend_verification(
        self,
        request: Request,
        data: JSONBody[EmailRequest],
        auth_service: NamedDependency[AuthService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> MessageResponse:
        await rate_limiter.enforce(MAIL_BY_IP, client_ip(request))
        await rate_limiter.enforce(MAIL_BY_EMAIL, data.email)
        await auth_service.resend_activation(data.email)
        return MessageResponse(message=NEUTRAL_MAIL)

    @post("/login", status_code=HTTP_200_OK)
    async def login(
        self,
        request: Request,
        data: JSONBody[LoginRequest],
        auth_service: NamedDependency[AuthService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> Response[UserResponse]:
        await rate_limiter.enforce(LOGIN_BY_IP, client_ip(request))
        await rate_limiter.enforce(LOGIN_BY_EMAIL, data.email)
        user, token = await auth_service.login(data)
        return Response(content=user_to_response(user), cookies=[session_cookie(token, remember=data.remember)])

    @delete("/logout", status_code=HTTP_200_OK)
    async def logout(self, request: Request) -> Response[MessageResponse]:
        token = request.cookies.get(COOKIE_NAME)
        if token:
            try:
                claims = decode_token(token)
                user = await User.objects().where(User.id == claims.user_id).first()
                if (
                    user is not None
                    and user.token_version == claims.token_version
                    and AccountStatus(user.status) in LOGIN_STATUSES
                ):
                    await record_activity(user.id, "logout")
                    await mark_signed_out(user.id)
            except UnauthorizedError:
                # Logout remains idempotent even for an expired or malformed cookie.
                pass
        return Response(content=MessageResponse(message="Déconnecté"), cookies=[cleared_cookie()])

    @get("/me", guards=[session_guard])
    async def me(self, current_user: NamedDependency[User]) -> UserResponse:
        return user_to_response(current_user)

    @patch("/me", guards=[active_user_guard])
    async def update_profile(
        self,
        data: JSONBody[UpdateProfileRequest],
        current_user: NamedDependency[User],
        auth_service: NamedDependency[AuthService],
    ) -> UserResponse:
        return user_to_response(await auth_service.update_profile(current_user, data))

    @get("/me/avatar", guards=[active_user_guard])
    async def get_avatar(
        self, current_user: NamedDependency[User], auth_service: NamedDependency[AuthService]
    ) -> AvatarResponse:
        return AvatarResponse(avatar=await auth_service.avatar(current_user))

    @put("/me/avatar", guards=[active_user_guard])
    async def set_avatar(
        self,
        data: JSONBody[AvatarRequest],
        current_user: NamedDependency[User],
        auth_service: NamedDependency[AuthService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> AvatarResponse:
        await rate_limiter.enforce(AVATAR_BY_USER, str(current_user.id))
        return AvatarResponse(avatar=await auth_service.set_avatar(current_user, data))

    @delete("/me/avatar", guards=[active_user_guard], status_code=HTTP_200_OK)
    async def remove_avatar(
        self, current_user: NamedDependency[User], auth_service: NamedDependency[AuthService]
    ) -> AvatarResponse:
        await auth_service.remove_avatar(current_user)
        return AvatarResponse(avatar=None)

    @patch("/me/password", guards=[active_user_guard])
    async def change_password(
        self,
        request: Request,
        data: JSONBody[ChangePasswordRequest],
        current_user: NamedDependency[User],
        auth_service: NamedDependency[AuthService],
    ) -> Response[MessageResponse]:
        claims = decode_token(request.cookies[COOKIE_NAME])
        remember = claims.remember
        token = await auth_service.change_password(current_user, data, remember=remember, mfa=claims.mfa)
        return Response(
            content=MessageResponse(message="Mot de passe mis à jour. Les autres sessions sont fermées."),
            cookies=[session_cookie(token, remember=remember)],
        )

    @post("/forgot-password", status_code=HTTP_202_ACCEPTED)
    async def forgot_password(
        self,
        request: Request,
        data: JSONBody[EmailRequest],
        auth_service: NamedDependency[AuthService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> MessageResponse:
        await rate_limiter.enforce(MAIL_BY_IP, client_ip(request))
        await rate_limiter.enforce(MAIL_BY_EMAIL, data.email)
        await auth_service.forgot_password(data.email)
        return MessageResponse(message=NEUTRAL_MAIL)

    @post("/reset-password", status_code=HTTP_200_OK)
    async def reset_password(
        self,
        request: Request,
        data: JSONBody[ResetPasswordRequest],
        auth_service: NamedDependency[AuthService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> MessageResponse:
        await rate_limiter.enforce(TOKEN_BY_IP, client_ip(request))
        await auth_service.reset_password(data.token, data.password)
        return MessageResponse(message="Mot de passe réinitialisé. Vous pouvez vous connecter.")


class MeController(Controller):
    path = "/me"
    tags = ["Me"]
    dependencies = _DEPENDENCIES

    @delete("/", guards=[session_guard], status_code=HTTP_200_OK)
    async def delete_account(
        self,
        data: JSONBody[DeleteAccountRequest],
        current_user: NamedDependency[User],
        auth_service: NamedDependency[AuthService],
    ) -> Response[MessageResponse]:
        await auth_service.delete_account(current_user, data.password)
        return Response(
            content=MessageResponse(message="Compte et historique supprimés."), cookies=[cleared_cookie()]
        )


def provide_admin_sign_in() -> AdminSignInService:
    return AdminSignInService()


class AdminSignInController(Controller):
    """Admin entry point (/admin/sign-in on the frontend): password, then the authenticator code.

    In production the reverse proxy should also restrict /api/auth/admin and /admin to the admin's network.
    """

    path = "/auth/admin"
    tags = ["Auth"]
    dependencies = {
        "admin_sign_in": Provide(provide_admin_sign_in, sync_to_thread=False),
        "rate_limiter": Provide(provide_rate_limiter, sync_to_thread=False),
    }

    @post("/login", status_code=HTTP_200_OK)
    async def login(
        self,
        request: Request,
        data: JSONBody[LoginRequest],
        admin_sign_in: NamedDependency[AdminSignInService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> AdminChallengeResponse:
        await rate_limiter.enforce(ADMIN_LOGIN_BY_IP, client_ip(request))
        await rate_limiter.enforce(LOGIN_BY_EMAIL, data.email)
        challenge = await admin_sign_in.start(data.email, data.password)
        return AdminChallengeResponse(challenge=challenge.token, step=challenge.step)

    @post("/totp/setup", status_code=HTTP_200_OK)
    async def setup(
        self, data: JSONBody[ChallengeRequest], admin_sign_in: NamedDependency[AdminSignInService]
    ) -> AdminEnrolmentResponse:
        enrolment = await admin_sign_in.enrolment(data.challenge)
        return AdminEnrolmentResponse(
            secret=enrolment.secret, otpauth_uri=enrolment.otpauth_uri, qr_code=enrolment.qr_code
        )

    @post("/totp/enable", status_code=HTTP_200_OK)
    async def enable(
        self,
        request: Request,
        data: JSONBody[AdminCodeRequest],
        admin_sign_in: NamedDependency[AdminSignInService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> Response[AdminSessionResponse]:
        await self._limit(request, data.challenge, rate_limiter)
        session = await admin_sign_in.enable(data.challenge, data.code or "")
        return _admin_session_response(session)

    @post("/totp/verify", status_code=HTTP_200_OK)
    async def verify(
        self,
        request: Request,
        data: JSONBody[AdminCodeRequest],
        admin_sign_in: NamedDependency[AdminSignInService],
        rate_limiter: NamedDependency[RateLimiter],
    ) -> Response[AdminSessionResponse]:
        await self._limit(request, data.challenge, rate_limiter)
        session = await admin_sign_in.verify(data.challenge, data.code, data.recovery_code)
        return _admin_session_response(session)

    @staticmethod
    async def _limit(request: Request, challenge: str, rate_limiter: RateLimiter) -> None:
        await rate_limiter.enforce(MFA_BY_IP, client_ip(request))
        # Per account, not per challenge: a fresh challenge must not reset the count.
        user_id, _ = decode_mfa_challenge(challenge)
        await rate_limiter.enforce(MFA_BY_ACCOUNT, str(user_id))


def _admin_session_response(session: AdminSession) -> Response[AdminSessionResponse]:
    # No "remember me" for an admin: a browser-session cookie over a token that expires after ADMIN_SESSION_HOURS.
    return Response(
        content=AdminSessionResponse(user=user_to_response(session.user), recovery_codes=session.recovery_codes),
        cookies=[session_cookie(session.token, remember=False)],
    )
