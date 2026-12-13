from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import EmailStr, StringConstraints, model_validator

from core.schemas import CamelModel
from features.auth.status import AccountStatus

# Same rule as the frontend (PASSWORD_MIN_LENGTH in features/auth/schemas.ts); the upper bound keeps
# Argon2 from hashing megabytes sent on purpose.
Password = Annotated[str, StringConstraints(min_length=12, max_length=128)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Token = Annotated[str, StringConstraints(min_length=16, max_length=128)]

Role = Literal["user", "admin"]

# Same list as PROFESSIONS in apps/frontend/src/shared/api/contracts.ts.
Profession = Literal[
    "medical_biologist",
    "clinical_geneticist",
    "genetic_counselor",
    "oncologist",
    "hematologist",
    "pediatrician",
    "bioinformatician",
    "researcher",
    "lab_technician",
    "intern",
    "teacher",
    "student",
    "other",
]


class RegisterRequest(CamelModel):
    # Who is asking: what the admin reads in the notification e-mail before deciding.
    full_name:              ShortText
    profession:             Profession
    organization:           ShortText
    email:                  EmailStr
    password:               Password
    # One checkbox on the form; both dates are stored as proof.
    terms_accepted:         Literal[True]
    no_patient_data_pledge: Literal[True]


class LoginRequest(CamelModel):
    email:    EmailStr
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    remember: bool = False


class EmailRequest(CamelModel):
    email: EmailStr


class TokenRequest(CamelModel):
    token: Token


class ResetPasswordRequest(CamelModel):
    token:    Token
    password: Password


class ChangePasswordRequest(CamelModel):
    current_password: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    new_password:     Password


class DeleteAccountRequest(CamelModel):
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class UpdateProfileRequest(CamelModel):
    full_name:    ShortText | None = None
    profession:   Profession | None = None
    organization: ShortText | None = None


class AvatarRequest(CamelModel):
    """Exactly one of: a preset icon id, or a photo as a data URL (re-encoded by the server)."""

    preset: Annotated[str, StringConstraints(pattern=r"^[a-z][a-z-]{0,39}$")] | None = None
    # 2 MB of image is about 2.8 M characters of base64.
    image: Annotated[str, StringConstraints(max_length=3_000_000)] | None = None

    @model_validator(mode="after")
    def exactly_one(self) -> "AvatarRequest":
        if (self.preset is None) == (self.image is None):
            raise ValueError("Send either preset or image")
        return self


class AvatarResponse(CamelModel):
    avatar: str | None  # preset id, photo data URL, or nothing


class UserResponse(CamelModel):
    id:           UUID
    email:        str
    full_name:    str
    role:         Role
    status:       AccountStatus
    profession:   Profession | None  # optional, completed by the user from the profile
    organization: str | None


class AccessRequestResponse(CamelModel):
    """A completed profile waiting for an admin decision."""

    id:                UUID
    email:             str
    full_name:         str
    profession:        Profession | None
    organization:      str | None
    intended_use:      str | None
    email_verified_at: datetime | None
    created_at:        datetime


class RejectRequest(CamelModel):
    # Sent in the refusal e-mail.
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""


class MessageResponse(CamelModel):
    message: str


class VerifyEmailResponse(CamelModel):
    """The activation link was valid: the account is open, the user can sign in."""

    status: Literal[AccountStatus.ACTIVE] = AccountStatus.ACTIVE


# ── Admin sign-in (features/auth/admin_sign_in.py) ───────────────────────────


class AdminChallengeResponse(CamelModel):
    """Password accepted: the next step is the authenticator code, or its first-time setup."""

    challenge: str
    step:      Literal["enroll", "verify"]


class ChallengeRequest(CamelModel):
    challenge: Annotated[str, StringConstraints(min_length=1, max_length=1000)]


class AdminEnrolmentResponse(CamelModel):
    secret:      str
    otpauth_uri: str
    qr_code:     str  # SVG data URI


class AdminCodeRequest(CamelModel):
    """A 6-digit code from the app, or one recovery code; exactly one of the two."""

    challenge:     Annotated[str, StringConstraints(min_length=1, max_length=1000)]
    code:          Annotated[str, StringConstraints(pattern=r"^\d{6}$")] | None = None
    recovery_code: Annotated[str, StringConstraints(min_length=10, max_length=20)] | None = None

    @model_validator(mode="after")
    def _one_factor(self) -> "AdminCodeRequest":
        if (self.code is None) == (self.recovery_code is None):
            raise ValueError("Saisissez un code de l'application ou un code de secours.")
        return self


class AdminSessionResponse(CamelModel):
    user:           UserResponse
    # Filled only at enrolment: the one time the recovery codes are shown.
    recovery_codes: list[str]
