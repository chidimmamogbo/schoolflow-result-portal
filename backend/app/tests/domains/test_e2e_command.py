"""The e2e command's flow mode (D-185).

Behaviour: the demo flow gets its own database, port and site address, never
the page sweep's; its API writes emails to the mail folder (emptied first, so
the test reads only this run's mail) and uses the fake gateway with a random
test webhook secret that is saved for the test and never the same twice; a
database whose name does not end in `_e2e` is refused. All data is fictional.
"""

from pathlib import Path

import pytest

from app.cli import e2e


def test_the_flow_has_its_own_database_port_and_site() -> None:
    assert e2e.FLOW.database != e2e.SWEEP.database
    assert e2e.FLOW.database.endswith("_e2e")
    assert e2e.FLOW.port != e2e.SWEEP.port
    assert e2e.FLOW.base_url != e2e.SWEEP.base_url
    assert e2e.FLOW.password_file != e2e.SWEEP.password_file


def test_the_flow_switches_on_the_mail_folder_and_the_fake_gateway(tmp_path: Path) -> None:
    mail = tmp_path / ".mail"
    mail.mkdir()
    (mail / "old.json").write_text("{}", encoding="utf-8")
    secret_file = tmp_path / ".auth" / "webhook-secret.txt"

    extra = e2e.flow_settings(mail_dir=mail, secret_file=secret_file)

    assert extra["E2E_MAIL_DIR"] == str(mail)
    assert extra["E2E_FAKE_GATEWAY"] == "1"
    assert list(mail.iterdir()) == []  # last run's mail is gone
    key = extra["PAYSTACK_SECRET_KEY"]
    assert key.startswith("sk_test_")
    assert secret_file.read_text(encoding="utf-8") == key


def test_each_flow_run_gets_a_new_webhook_secret(tmp_path: Path) -> None:
    secret_file = tmp_path / "webhook-secret.txt"
    first = e2e.flow_settings(mail_dir=tmp_path / "m", secret_file=secret_file)
    second = e2e.flow_settings(mail_dir=tmp_path / "m", secret_file=secret_file)

    assert first["PAYSTACK_SECRET_KEY"] != second["PAYSTACK_SECRET_KEY"]


def test_a_database_not_named_e2e_is_refused() -> None:
    env = {"DATABASE_URL_MIGRATIONS": "postgresql+psycopg://owner@db/schoolflow"}

    with pytest.raises(SystemExit, match="must end in _e2e"):
        e2e.rebuild(env, e2e.FLOW)
