"""`python -m app.cli.e2e`: a fresh, seeded database for the Playwright tests (Phase 9, D-184).

    uv run python -m app.cli.e2e            # rebuild and seed schoolflow_e2e, then serve on :8001
    uv run python -m app.cli.e2e --no-serve # rebuild and seed only
    E2E_REUSE=1 uv run python -m app.cli.e2e # keep an already seeded schoolflow_e2e
    uv run python -m app.cli.e2e --flow     # the demo flow's own database, served on :8002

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

With --flow (the 38-step demo flow, D-185) it is `schoolflow_flow_e2e`
instead, always rebuilt, holding only the super admin: the flow builds the
schools itself. Its API writes emails to `frontend/e2e/.mail/` (CHANGE J) and
uses the fake payment gateway with a new random test webhook secret, saved
in `frontend/e2e/.auth/` for the test to sign with (CHANGE K).

Safety: only a database whose name ends in `_e2e`, and only with
APP_ENV=local (CI sets APP_ENV=local too, on its own throwaway server).
"""

import argparse
import os
import secrets
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from sqlalchemy import create_engine, text

# backend/app/cli/e2e.py -> the repository root -> the tests' git-ignored folders.
E2E_FOLDER = Path(__file__).resolve().parents[3] / "frontend/e2e"
AUTH = E2E_FOLDER / ".auth"
MAIL = E2E_FOLDER / ".mail"


@dataclass(frozen=True)
class Target:
    """One end-to-end database and the API and site that use it."""

    database: str
    port: int
    base_url: str  # the frontend Playwright starts for it
    password_file: Path


SWEEP = Target("schoolflow_e2e", 8001, "http://localhost:3100", AUTH / "seed-password.txt")
FLOW = Target("schoolflow_flow_e2e", 8002, "http://localhost:3200", AUTH / "flow-password.txt")
WEBHOOK_SECRET_FILE = AUTH / "flow-webhook-secret.txt"


def new_seed_password(target: Target = SWEEP) -> str:
    """A fresh password for every demo account in this database (32 characters)."""
    password = secrets.token_urlsafe(24)
    target.password_file.parent.mkdir(parents=True, exist_ok=True)
    target.password_file.write_text(password, encoding="utf-8")
    return password


def flow_settings(
    *, mail_dir: Path = MAIL, secret_file: Path = WEBHOOK_SECRET_FILE
) -> dict[str, str]:
    """The flow API's switches (CHANGE J, K): an empty mail folder, the fake
    gateway, and a new random test webhook secret saved for the test."""
    shutil.rmtree(mail_dir, ignore_errors=True)
    mail_dir.mkdir(parents=True, exist_ok=True)
    key = f"sk_test_{secrets.token_hex(20)}"
    secret_file.parent.mkdir(parents=True, exist_ok=True)
    secret_file.write_text(key, encoding="utf-8")
    return {"E2E_MAIL_DIR": str(mail_dir), "E2E_FAKE_GATEWAY": "1", "PAYSTACK_SECRET_KEY": key}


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


def e2e_environment(target: Target = SWEEP) -> dict[str, str]:
    """Your settings, with every database URL pointed at the target's database."""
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
            env[name] = with_database(value.get_secret_value(), target.database)
    env["APP_BASE_URL"] = target.base_url
    return env


def rebuild(env: dict[str, str], target: Target = SWEEP) -> None:
    """Create the target's database if needed, then drop and rebuild its tables."""
    owner = env["DATABASE_URL_MIGRATIONS"]
    if not urlsplit(owner).path.rstrip("/").endswith("_e2e"):
        raise SystemExit("Refusing: the end-to-end database name must end in _e2e.")
    maintenance = create_engine(with_database(owner, "postgres"), isolation_level="AUTOCOMMIT")
    with maintenance.connect() as connection:
        exists = connection.scalar(
            text("select 1 from pg_database where datname = :n"), {"n": target.database}
        )
        if not exists:
            connection.execute(text(f'create database "{target.database}"'))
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
            text("select 1 from pg_database where datname = :n"), {"n": SWEEP.database}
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


def create_flow_super_admin(env: dict[str, str]) -> None:
    """The flow's only account: the super admin, with the flow's own password."""
    from sqlalchemy.orm import Session

    from app.cli.demo.platform import SUPER_ADMIN
    from app.cli.super_admin import create_super_admin

    engine = create_engine(env["DATABASE_URL_MIGRATIONS"])
    try:
        with Session(engine) as session, session.begin():
            create_super_admin(
                session, username=SUPER_ADMIN, full_name="Platform Admin", email=None,
                password=new_seed_password(FLOW),
            )  # fmt: skip
    finally:
        engine.dispose()


def run(command: list[str], env: dict[str, str]) -> None:
    # Fixed module names from this file only, never user input.
    subprocess.run([sys.executable, "-m", *command], env=env, check=True)  # noqa: S603


def main(argv: list[str] | None = None) -> int:
    top = argparse.ArgumentParser(prog="python -m app.cli.e2e")
    top.add_argument("--no-serve", action="store_true", help="Rebuild and seed only.")
    top.add_argument("--flow", action="store_true", help="The demo flow's database (D-185).")
    args = top.parse_args(argv)
    if args.flow:
        env = e2e_environment(FLOW)
        print(f"Rebuilding {FLOW.database} ...", flush=True)
        rebuild(env, FLOW)
        create_flow_super_admin(env)
        return 0 if args.no_serve else serve(env | flow_settings(), FLOW)
    env = e2e_environment()
    # Without its password file nobody could sign in, so the database is rebuilt.
    if os.environ.get("E2E_REUSE") == "1" and SWEEP.password_file.exists() and seeded(env):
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
    return serve(env, SWEEP)


def serve(env: dict[str, str], target: Target) -> int:
    print(f"Serving the API on http://127.0.0.1:{target.port}", flush=True)
    # A child process (not exec), so Playwright can stop it on Windows too.
    # Idle connections are kept 75 seconds (uvicorn's default is 5), so the
    # frontend's proxy always lets go first. "socket hang up" errors turned out
    # to be the proxy's 30-second limit instead (CHANGE H); this stays, harmless.
    run(
        ["uvicorn", "app.main:app", "--port", str(target.port), "--timeout-keep-alive", "75"],
        env,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
