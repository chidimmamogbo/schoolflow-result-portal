"""`python -m app.cli.e2e`: a fresh, seeded database for the Playwright tests (Phase 9, D-184).

    uv run python -m app.cli.e2e            # rebuild and seed schoolflow_e2e, then serve on :8001
    uv run python -m app.cli.e2e --no-serve # rebuild and seed only
    E2E_REUSE=1 uv run python -m app.cli.e2e # keep an already seeded schoolflow_e2e

Every DATABASE_URL* from your settings is pointed at the database
`schoolflow_e2e` in the same PostgreSQL server (created the first time), so
your own demo database is never touched. The tables are dropped and built
again from the migrations, the demo seed runs with a new random password,
then the API starts on port 8001 for the frontend that Playwright starts on
port 3100.

The password is never in the code (gitleaks, Chidimma 2026-12-01): each
fresh database gets its own, saved in the git-ignored
`frontend/e2e/.auth/seed-password.txt`, where the tests read it.

Rebuilding and seeding takes a few minutes in CI but can take half an hour
on a slow laptop, so with E2E_REUSE=1 (Playwright sets it locally) an
already seeded schoolflow_e2e is kept (when its password file is there): only
the super admin's two-factor set-up is forgotten, so the sign-in test can set
it up again.

Safety: only a database whose name ends in `_e2e`, and only with
APP_ENV=local (CI sets APP_ENV=local too, on its own throwaway server).
"""

import argparse
import os
import secrets
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from sqlalchemy import create_engine, text

E2E_DATABASE = "schoolflow_e2e"
PORT = 8001
# backend/app/cli/e2e.py -> the repository root -> the tests' git-ignored folder.
PASSWORD_FILE = Path(__file__).resolve().parents[3] / "frontend/e2e/.auth/seed-password.txt"


def new_seed_password() -> str:
    """A fresh password for every demo account in this database (32 characters)."""
    password = secrets.token_urlsafe(24)
    PASSWORD_FILE.parent.mkdir(parents=True, exist_ok=True)
    PASSWORD_FILE.write_text(password, encoding="utf-8")
    return password


URL_SETTINGS = (
    "DATABASE_URL",
    "DATABASE_URL_PLATFORM",
    "DATABASE_URL_SENDER",
    "DATABASE_URL_VERIFIER",
    "DATABASE_URL_MIGRATIONS",
)


def with_database(url: str, name: str) -> str:
    parts = urlsplit(url)
    return urlunsplit(parts._replace(path=f"/{name}"))


def e2e_environment() -> dict[str, str]:
    """Your settings, with every database URL pointed at schoolflow_e2e."""
    from app.core.config import get_settings, load_migration_settings

    settings = get_settings()
    if settings.app_env != "local":
        raise SystemExit("The end-to-end database is only for APP_ENV=local.")
    values = {
        "DATABASE_URL": settings.database_url,
        "DATABASE_URL_PLATFORM": settings.database_url_platform,
        "DATABASE_URL_SENDER": settings.database_url_sender,
        "DATABASE_URL_VERIFIER": settings.database_url_verifier,
        "DATABASE_URL_MIGRATIONS": load_migration_settings().database_url_migrations,
    }
    missing = [name for name, value in values.items() if value is None]
    if missing:
        raise SystemExit(f"Set {', '.join(missing)} first (see backend/.env.example).")
    env = dict(os.environ)
    for name, value in values.items():
        if value is not None:
            env[name] = with_database(value.get_secret_value(), E2E_DATABASE)
    env["APP_BASE_URL"] = "http://localhost:3100"
    return env


def rebuild(env: dict[str, str]) -> None:
    """Create schoolflow_e2e if needed, then drop and rebuild its tables."""
    owner = env["DATABASE_URL_MIGRATIONS"]
    if not urlsplit(owner).path.rstrip("/").endswith("_e2e"):
        raise SystemExit("Refusing: the end-to-end database name must end in _e2e.")
    maintenance = create_engine(with_database(owner, "postgres"), isolation_level="AUTOCOMMIT")
    with maintenance.connect() as connection:
        exists = connection.scalar(
            text("select 1 from pg_database where datname = :n"), {"n": E2E_DATABASE}
        )
        if not exists:
            connection.execute(text(f'create database "{E2E_DATABASE}"'))
    maintenance.dispose()
    engine = create_engine(owner)
    with engine.begin() as connection:
        connection.execute(text("drop schema public cascade"))
        connection.execute(text("create schema public"))
    engine.dispose()
    run(["alembic", "upgrade", "head"], env)


def seeded(env: dict[str, str]) -> bool:
    """schoolflow_e2e exists and the seed finished (its schools have invoices)."""
    owner = env["DATABASE_URL_MIGRATIONS"]
    maintenance = create_engine(with_database(owner, "postgres"), isolation_level="AUTOCOMMIT")
    with maintenance.connect() as connection:
        exists = connection.scalar(
            text("select 1 from pg_database where datname = :n"), {"n": E2E_DATABASE}
        )
    maintenance.dispose()
    if not exists:
        return False
    engine = create_engine(owner)
    try:
        with engine.connect() as connection:
            return bool(
                connection.scalar(text("select to_regclass('public.invoices') is not null"))
            ) and bool(connection.scalar(text("select exists (select 1 from invoices)")))
    finally:
        engine.dispose()


def forget_authenticator(env: dict[str, str]) -> None:
    """The super admin sets up two-factor again at the next sign-in (D-043)."""
    engine = create_engine(env["DATABASE_URL_MIGRATIONS"])
    with engine.begin() as connection:
        connection.execute(
            text(
                "update users set totp_secret = null, totp_confirmed_at = null,"
                " totp_last_step = null where is_super_admin"
            )
        )
        connection.execute(text("delete from recovery_codes"))
        connection.execute(
            text(
                "delete from user_sessions"
                " where user_id in (select id from users where is_super_admin)"
            )
        )
    engine.dispose()


def run(command: list[str], env: dict[str, str]) -> None:
    # Fixed module names from this file only, never user input.
    subprocess.run([sys.executable, "-m", *command], env=env, check=True)  # noqa: S603


def main(argv: list[str] | None = None) -> int:
    top = argparse.ArgumentParser(prog="python -m app.cli.e2e")
    top.add_argument("--no-serve", action="store_true", help="Rebuild and seed only.")
    args = top.parse_args(argv)
    env = e2e_environment()
    # Without its password file nobody could sign in, so the database is rebuilt.
    if os.environ.get("E2E_REUSE") == "1" and PASSWORD_FILE.exists() and seeded(env):
        print("Keeping the seeded schoolflow_e2e (E2E_REUSE=1).", flush=True)
        # Any migration added since it was seeded (quick when there is none).
        run(["alembic", "upgrade", "head"], env)
        forget_authenticator(env)
    else:
        print("Rebuilding schoolflow_e2e ...", flush=True)
        rebuild(env)
        print("Seeding ...", flush=True)
        run(["app.cli.demo"], env | {"SEED_PASSWORD": new_seed_password()})
    if args.no_serve:
        return 0
    print(f"Serving the API on http://127.0.0.1:{PORT}", flush=True)
    # A child process (not exec), so Playwright can stop it on Windows too.
    # Idle connections are kept 75 seconds (uvicorn's default is 5), so the
    # frontend's proxy always lets go first. "socket hang up" errors turned out
    # to be the proxy's 30-second limit instead (CHANGE H); this stays, harmless.
    run(
        ["uvicorn", "app.main:app", "--port", str(PORT), "--timeout-keep-alive", "75"],
        env,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
