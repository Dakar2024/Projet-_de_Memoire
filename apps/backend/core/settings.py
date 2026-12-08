from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # extra="ignore": the shared .env also holds compose-only keys (API_PORT, DB_PORT).
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # App
    APP_NAME: str  = "Genomica"
    APP_ENV:  str  = "development"
    DEBUG:    bool = False

    # Server
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # CORS
    ALLOWED_ORIGINS: list[str] = ["http://localhost:3001"]

    # Database
    POSTGRES_HOST:     str = "localhost"
    POSTGRES_PORT:     int = 5432
    POSTGRES_USER:     str
    POSTGRES_PASSWORD: str
    POSTGRES_DB:       str

    # Auth
    SECRET_KEY:                  str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day, session cookie
    SESSION_REMEMBER_DAYS:       int = 30       # "remember me" checked: persistent cookie
    # The activation link arrives with the approval e-mail, maybe days after the request: a week to use it.
    ACTIVATION_TOKEN_HOURS:      int = 7 * 24
    RESET_TOKEN_MINUTES:         int = 60
    # Admin sessions: shorter, never "remember me", and only after the second factor.
    ADMIN_SESSION_HOURS:         int = 8
    ADMIN_MFA_CHALLENGE_MINUTES: int = 5

    # Client IP for rate limits. The frontend server calls this API for every user, so the socket
    # address is always its own: trust the last X-Forwarded-For entry only when the API is reachable
    # from that server alone (true in compose, never when the port is public).
    TRUST_FORWARDED_FOR: bool = False

    # Seed admin (created on startup if missing)
    ADMIN_EMAIL:    str
    ADMIN_PASSWORD: str
    ADMIN_NAME:     str = "Administrateur"

    # Mail — Resend SMTP, same provider as the pipeline alerts. Port 465 is implicit TLS
    # (MAIL_USE_TLS), not STARTTLS: set MAIL_STARTTLS=true only for a 587 server.
    MAIL_SERVER:   str  = "smtp.resend.com"
    MAIL_PORT:     int  = 465
    MAIL_USERNAME: str  = "resend"
    MAIL_PASSWORD: str  = ""
    MAIL_FROM:     str  = ""
    MAIL_USE_TLS:  bool = True
    MAIL_STARTTLS: bool = False

    # Redis (Huey task queue, rate limit counters)
    REDIS_URL: str = "redis://localhost:6379/0"

    # RAG gateway (docker network genomique_rag-api-ingress). The key stays on the server.
    RAG_BASE_URL:  str   = "http://genomique-rag-gateway:8080"
    RAG_API_KEY:   str   = ""
    RAG_TIMEOUT_S: float = 135.0  # the RAG stops at 120 s, nginx at 130 s

    # Gold layer (gold/analytique on MinIO), read with the analytics-only account: read access to that
    # prefix and nothing else (docker/minio/create-buckets.sh). Reached through the MinIO proxy.
    LAKE_GOLD_URI:           str   = "s3://gold/analytique"
    LAKE_ENDPOINT_URL:       str   = "http://minio:9000"
    LAKE_ACCESS_KEY:         str   = ""
    LAKE_SECRET_KEY:         str   = ""
    # The Gold changes once a month: an hour-old snapshot is never wrong for long.
    ANALYTICS_CACHE_SECONDS: int   = 3600

    # Frontend
    FRONTEND_URL: str = "http://localhost:3001"


# Required fields come from the environment (.env), which pyright cannot see.
settings = Settings()  # pyright: ignore[reportCallIssue]
