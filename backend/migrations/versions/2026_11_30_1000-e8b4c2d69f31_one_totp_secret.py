"""Migration 31: one authenticator secret, even when set-up runs twice (CHANGE E).

Chidimma 2026-11-30; D-183. auth_totp_start(secret) used to replace an
unconfirmed secret, so two
set-up requests close together (a double click, React running an effect
twice in development) could leave the page showing one secret and the
database holding another, and the first code could never match.

Now it stores a secret only when none is stored yet and returns whether it
did; the caller then reads the secret that won. The row lock taken by the
update makes the second of two simultaneous requests wait and then find the
first one's secret. `reset-super-admin` still clears it for a fresh set-up.

Revision ID: e8b4c2d69f31
Revises: d7a3f1c58e24
Create Date: 2026-11-30 10:00:00.000000

"""

# ruff: noqa: S608 -- the SQL is fixed text; the condition is a constant from this file.
from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e8b4c2d69f31"
down_revision: str | Sequence[str] | None = "d7a3f1c58e24"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def start(condition: str) -> str:
    return f"""
create or replace function auth_totp_start(secret bytea) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
    if not public.auth_is_super_admin() then
        return false;
    end if;
    update public.users u
       set totp_secret = auth_totp_start.secret, totp_last_step = null
     where u.id = public.app_current_user_id() and {condition};
    return found;
end
$$;
"""


def upgrade() -> None:
    """Upgrade schema."""
    # Hand-written (D-023): one function.
    op.execute(start("u.totp_confirmed_at is null and u.totp_secret is null"))


def downgrade() -> None:
    """Downgrade schema."""
    op.execute(start("u.totp_confirmed_at is null"))
