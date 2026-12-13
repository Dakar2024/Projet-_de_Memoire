from piccolo.columns import UUID, Bytea, ForeignKey, Integer, Text, Timestamptz, Varchar
from piccolo.columns.base import OnDelete
from piccolo.table import Table

from features.auth.status import AccountStatus


class User(Table, tablename="users"):
    id                        = UUID(primary_key=True)
    email                     = Varchar(length=320, unique=True, index=True)  # stored lower-case
    hashed_password           = Varchar(length=255)
    full_name                 = Varchar(length=255, default="")
    role                      = Varchar(length=16, default="user")  # admin | user
    # Single source of truth for access; only AuthService.transition() writes it.
    status                    = Varchar(length=32, default=AccountStatus.PENDING_REVIEW.value, index=True)
    profession                = Varchar(length=64, null=True, default=None)
    organization              = Varchar(length=255, null=True, default=None)
    intended_use              = Text(null=True, default=None)
    email_verified_at         = Timestamptz(null=True, default=None)
    approved_at               = Timestamptz(null=True, default=None)
    approved_by               = ForeignKey(references="self", null=True, default=None, on_delete=OnDelete.set_null)
    last_login_at             = Timestamptz(null=True, default=None)
    # Presence (features/auth/presence.py): last request of the open session, cleared on sign-out.
    last_seen_at              = Timestamptz(null=True, default=None)
    rejection_reason          = Text(null=True, default=None)
    terms_accepted_at         = Timestamptz(null=True, default=None)
    no_patient_data_pledge_at = Timestamptz(null=True, default=None)
    daily_quota_override      = Integer(null=True, default=None)
    # Either a preset icon id or a 256 px WebP photo (features/auth/avatar.py); a photo wins when both are set.
    avatar_preset             = Varchar(length=40, null=True, default=None)
    avatar_image              = Bytea(null=True, default=None)
    # Copied into the session token as `tv`; bumping it signs out every existing session.
    token_version             = Integer(default=0)
    # Admin second factor (features/auth/mfa.py): the TOTP secret, encrypted; enabled once a first code matched.
    totp_secret               = Text(null=True, default=None)
    totp_enabled_at           = Timestamptz(null=True, default=None)
    # Last 30 s step accepted: a code seen once cannot be replayed within its validity window.
    totp_last_step            = Integer(null=True, default=None)
    created_at                = Timestamptz()


class EmailVerificationToken(Table, tablename="email_verification_tokens"):
    id         = UUID(primary_key=True)
    user       = ForeignKey(references=User, on_delete=OnDelete.cascade)
    token_hash = Varchar(length=64, unique=True, index=True)  # SHA-256, never the token itself
    expires_at = Timestamptz()
    used_at    = Timestamptz(null=True, default=None)
    created_at = Timestamptz()


class PasswordResetToken(Table, tablename="password_reset_tokens"):
    id         = UUID(primary_key=True)
    user       = ForeignKey(references=User, on_delete=OnDelete.cascade)
    token_hash = Varchar(length=64, unique=True, index=True)  # SHA-256, never the token itself
    expires_at = Timestamptz()
    used_at    = Timestamptz(null=True, default=None)
    created_at = Timestamptz()


class MfaRecoveryCode(Table, tablename="mfa_recovery_codes"):
    """Single-use codes that replace the authenticator app once; shown a single time, stored hashed."""

    id         = UUID(primary_key=True)
    user       = ForeignKey(references=User, on_delete=OnDelete.cascade)
    code_hash  = Varchar(length=64, unique=True, index=True)  # SHA-256 of the normalized code
    used_at    = Timestamptz(null=True, default=None)
    created_at = Timestamptz()
