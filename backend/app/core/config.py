"""App settings, read from environment variables (and backend/.env locally).

Decision D-020: the app refuses to start with missing or invalid settings, so a
mistake in Vercel's environment settings shows up at once as a clear error,
not later as a strange failure in the middle of a request. Names match
backend/.env.example. Settings for email, payments and Sentry join here when
their modules are built.
"""

import base64
import binascii
from functools import lru_cache
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, HttpUrl, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# SQLAlchemy reads the driver from the URL: "+psycopg" means psycopg 3 (D-017).
POSTGRES_PSYCOPG_PREFIX = "postgresql+psycopg://"


def key_bytes(encoded: str) -> bytes:
    """URL-safe base64 to bytes; empty when it is not base64 at all."""
    try:
        return base64.urlsafe_b64decode(encoded.encode())
    except ValueError, binascii.Error:
        return b""


def must_be_postgres_with_psycopg(value: SecretStr | None) -> SecretStr | None:
    if value is not None and not value.get_secret_value().startswith(POSTGRES_PSYCOPG_PREFIX):
        # The message names the expected format, never the value itself.
        raise ValueError(f"must start with {POSTGRES_PSYCOPG_PREFIX}")
    return value


ENV_CONFIG = SettingsConfigDict(
    env_file=".env",
    env_file_encoding="utf-8",
    # backend/.env may hold names for modules not built yet; ignore them
    # here rather than crash. Each module adds its own required fields.
    extra="ignore",
    # A refused value is never repeated in the error: it could be a secret.
    hide_input_in_errors=True,
)


class Settings(BaseSettings):
    model_config = ENV_CONFIG

    app_env: Literal["local", "staging", "production"]
    app_base_url: HttpUrl
    # SecretStr prints as "**********", so secrets never leak into logs.
    app_secret_key: SecretStr = Field(min_length=32)
    database_url: SecretStr
    # The super admin's pages only (role app_platform, D-051). Without it those pages
    # answer 503 (making it required needs a CHANGE: an existing test omits it).
    database_url_platform: SecretStr | None = None
    # The public verification page only (role app_verifier, D-076): it can call
    # verify_report() and nothing else. Without it /verify answers 503.
    database_url_verifier: SecretStr | None = None
    # The background email sender only (role app_sender, D-153): it reads the outbox and
    # updates its sending columns. Without it the sender does not run.
    database_url_sender: SecretStr | None = None
    # Resend (D-078): a sending-only key; empty means emails stay queued.
    resend_api_key: SecretStr | None = None
    # The sending subdomain (D-079): emails come from no-reply@<this>.
    email_from_domain: str = "notify.meritiaa.com"
    # Resend Free allows 100 a day; the sender stops at this many (D-082).
    email_daily_limit: int = Field(default=95, ge=1, le=10_000)
    # Vercel sends it with the daily cron call (D-177); without it the call is refused.
    cron_secret: SecretStr | None = Field(default=None, min_length=16)
    # Paystack (D-087): test keys only in the MVP. Without it payments answer 503 and
    # webhooks cannot be checked.
    paystack_secret_key: SecretStr | None = None
    # Encrypts the super admin's authenticator secret (D-043): 32 random bytes as
    # URL-safe base64. Without it two-factor login answers 503, so the super admin
    # cannot log in: set it in every environment.
    totp_encryption_key: SecretStr | None = None
    # End-to-end runs only (CHANGE J and K, D-185); `python -m app.cli.e2e` sets them.
    # E2E_MAIL_DIR: emails are written there as files instead of sent through Resend.
    # E2E_FAKE_GATEWAY: payments go through a fake gateway, never Paystack.
    # Both refuse to start anywhere but local (see `e2e_only_locally`).
    e2e_mail_dir: Path | None = None
    e2e_fake_gateway: bool = False
    database_url_migrations: SecretStr | None = None
    test_database_url: SecretStr | None = None

    _check_urls = field_validator(
        "database_url",
        "database_url_platform",
        "database_url_verifier",
        "database_url_sender",
        "database_url_migrations",
        "test_database_url",
    )(must_be_postgres_with_psycopg)

    @field_validator("paystack_secret_key")
    @classmethod
    def only_test_keys(cls, value: SecretStr | None) -> SecretStr | None:
        key = value.get_secret_value() if value is not None else ""
        if key and not key.startswith("sk_test_"):
            # The message names the expected format, never the value itself.
            raise ValueError("must be a Paystack test key (sk_test_...) in the MVP")
        return value

    @field_validator("totp_encryption_key")
    @classmethod
    def thirty_two_bytes(cls, value: SecretStr | None) -> SecretStr | None:
        if value is not None and len(key_bytes(value.get_secret_value())) != 32:
            # The message names the expected format, never the value itself.
            raise ValueError("must be 32 random bytes as URL-safe base64")
        return value

    @model_validator(mode="after")
    def e2e_only_locally(self) -> Self:
        if self.app_env != "local" and (self.e2e_mail_dir is not None or self.e2e_fake_gateway):
            raise ValueError("E2E_MAIL_DIR and E2E_FAKE_GATEWAY work only on your own machine")
        return self

    @property
    def debug(self) -> bool:
        """Debug output and the /docs page only on your own machine (D-020)."""
        return self.app_env == "local"


class MigrationSettings(BaseSettings):
    """Only what Alembic needs, so migrations run without the app's other settings."""

    model_config = ENV_CONFIG

    database_url_migrations: SecretStr

    _check_url = field_validator("database_url_migrations")(must_be_postgres_with_psycopg)


def load_migration_settings(env_file: str | None = ".env") -> MigrationSettings:
    return MigrationSettings(_env_file=env_file)  # pyright: ignore[reportCallIssue]


def load_settings(env_file: str | None = ".env") -> Settings:
    """Read settings now; raises pydantic.ValidationError if any are missing or wrong."""
    # Pyright cannot see that the required fields come from the environment.
    return Settings(_env_file=env_file)  # pyright: ignore[reportCallIssue]


@lru_cache
def get_settings() -> Settings:
    """The settings the app uses, read once and then reused (like a PHP constant)."""
    return load_settings()
