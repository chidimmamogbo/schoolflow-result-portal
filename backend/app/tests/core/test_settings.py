"""Tests for the app settings (decision D-020: fail fast on missing or invalid values).

Behaviour: the app refuses to start when a required setting is missing or
invalid, debug is on only for local development, and secret values never
appear when the settings object is printed or logged.

Each test builds its own environment with `monkeypatch` and passes
`env_file=None`, so your real backend/.env never affects the result.
"""

import pytest
from pydantic import ValidationError

from app.core.config import Settings, load_migration_settings, load_settings

VALID_ENV = {
    "APP_ENV": "local",
    "APP_BASE_URL": "http://localhost:3000",
    "APP_SECRET_KEY": "test-only-secret-key-that-is-long-enough-123",
    "DATABASE_URL": "postgresql+psycopg://app_user:test_pw_123@localhost:5432/schoolflow",
}


@pytest.fixture
def env(monkeypatch: pytest.MonkeyPatch) -> pytest.MonkeyPatch:
    """Start every test from a valid environment; tests then break one value."""
    for name in (
        *VALID_ENV,
        "DATABASE_URL_MIGRATIONS",
        "TEST_DATABASE_URL",
        "E2E_MAIL_DIR",
        "E2E_FAKE_GATEWAY",
    ):
        monkeypatch.delenv(name, raising=False)
    for name, value in VALID_ENV.items():
        monkeypatch.setenv(name, value)
    return monkeypatch


def load() -> Settings:
    return load_settings(env_file=None)


def test_valid_settings_load(env: pytest.MonkeyPatch) -> None:
    settings = load()

    assert settings.app_env == "local"
    assert settings.debug is True


@pytest.mark.parametrize("app_env", ["staging", "production"])
def test_debug_is_off_outside_local(env: pytest.MonkeyPatch, app_env: str) -> None:
    env.setenv("APP_ENV", app_env)

    assert load().debug is False


@pytest.mark.parametrize("missing", list(VALID_ENV))
def test_missing_required_setting_refuses_to_start(env: pytest.MonkeyPatch, missing: str) -> None:
    env.delenv(missing)

    with pytest.raises(ValidationError) as error:
        load()

    assert missing.lower() in str(error.value)


def test_unknown_app_env_is_rejected(env: pytest.MonkeyPatch) -> None:
    env.setenv("APP_ENV", "dev")

    with pytest.raises(ValidationError):
        load()


def test_short_secret_key_is_rejected(env: pytest.MonkeyPatch) -> None:
    env.setenv("APP_SECRET_KEY", "too-short")

    with pytest.raises(ValidationError):
        load()


@pytest.mark.parametrize(
    "url",
    [
        "sqlite:///schoolflow.db",  # never SQLite (D-030)
        "postgresql://app_user:pw@localhost/schoolflow",  # wrong driver: we use psycopg 3
        "mysql+pymysql://u:pw@localhost/schoolflow",
    ],
)
def test_database_url_must_be_postgres_with_psycopg(env: pytest.MonkeyPatch, url: str) -> None:
    env.setenv("DATABASE_URL", url)

    with pytest.raises(ValidationError):
        load()


def test_secrets_are_hidden_when_printed(env: pytest.MonkeyPatch) -> None:
    settings = load()
    shown = f"{settings!r} {settings!s}"

    assert "test-only-secret-key" not in shown
    assert "test_pw_123" not in shown
    # The real values are still there for the code that needs them.
    assert settings.database_url.get_secret_value().endswith("/schoolflow")


def test_migrations_need_only_their_own_url(env: pytest.MonkeyPatch) -> None:
    env.delenv("APP_SECRET_KEY")  # not needed to run migrations
    env.setenv("DATABASE_URL_MIGRATIONS", "postgresql+psycopg://owner:pw@localhost/schoolflow")

    assert load_migration_settings(env_file=None).database_url_migrations


@pytest.mark.parametrize("url", [None, "sqlite:///schoolflow.db"])
def test_migrations_refuse_a_missing_or_wrong_url(env: pytest.MonkeyPatch, url: str | None) -> None:
    if url is not None:
        env.setenv("DATABASE_URL_MIGRATIONS", url)

    with pytest.raises(ValidationError):
        load_migration_settings(env_file=None)


# --- CHANGE J and K: the end-to-end switches work only on your own machine --------------
E2E_SWITCHES = {"E2E_MAIL_DIR": "../frontend/e2e/.mail", "E2E_FAKE_GATEWAY": "1"}


@pytest.mark.parametrize("name", E2E_SWITCHES)
def test_the_e2e_switches_load_locally(env: pytest.MonkeyPatch, name: str) -> None:
    env.setenv(name, E2E_SWITCHES[name])

    settings = load()

    assert settings.e2e_mail_dir is not None or settings.e2e_fake_gateway


@pytest.mark.parametrize("app_env", ["staging", "production"])
@pytest.mark.parametrize("name", E2E_SWITCHES)
def test_the_e2e_switches_refuse_to_start_outside_local(
    env: pytest.MonkeyPatch, app_env: str, name: str
) -> None:
    # Emails written to a folder, or a payment nobody made, must never reach a
    # real school: the app refuses to start instead.
    env.setenv("APP_ENV", app_env)
    env.setenv(name, E2E_SWITCHES[name])

    with pytest.raises(ValidationError, match="only on your own machine"):
        load()


def test_the_e2e_switches_are_off_by_default(env: pytest.MonkeyPatch) -> None:
    settings = load()

    assert (settings.e2e_mail_dir, settings.e2e_fake_gateway) == (None, False)
