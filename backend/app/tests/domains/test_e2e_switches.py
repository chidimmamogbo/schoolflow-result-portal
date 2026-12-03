"""The end-to-end switches (CHANGE J and K, D-185).

Behaviour: with E2E_MAIL_DIR set, the email sender writes each email as a JSON
file in that folder instead of sending it through Resend (so a browser test can
follow an activation link); with E2E_FAKE_GATEWAY on, payments go through a fake
gateway that sends the browser straight back to our callback page and confirms
only the amount and reference it was started with. Settings refuse both outside
local (tests/core/test_settings.py). All data is fictional.
"""

import json
from functools import partial
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.platform.email import trigger
from app.platform.email.provider import FolderProvider, OutgoingEmail
from app.platform.payments.gateway import FakeGateway, GatewayError
from app.src.billing import processing

SENDER_URL = SecretStr("postgresql+psycopg://app_sender@db/schoolflow_flow_e2e")


def email(to: str = "ngozi.okeke@gmc.example", key: str = "activation:1") -> OutgoingEmail:
    return OutgoingEmail(
        sender="Greenfield Model College <no-reply@notify.meritiaa.com>",
        to=to,
        subject="Set up your SchoolFlow account",
        html="<p>Set your password: http://localhost:3100/activate#token</p>",
        text="Set your password: http://localhost:3100/activate#token",
        reply_to="office@gmc.example",
        idempotency_key=key,
    )


# --- CHANGE J: emails to a folder -------------------------------------------------------
def test_the_folder_provider_writes_one_file_per_email(tmp_path: Path) -> None:
    provider = FolderProvider(tmp_path)

    first = provider.send(email())
    second = provider.send(email("tunde.adebayo@gmc.example", "activation:2"))

    files = sorted(tmp_path.glob("*.json"))
    assert len(files) == 2
    assert first != second
    saved = [json.loads(f.read_text(encoding="utf-8")) for f in files]
    assert {s["to"] for s in saved} == {"ngozi.okeke@gmc.example", "tunde.adebayo@gmc.example"}
    one = next(s for s in saved if s["to"] == "ngozi.okeke@gmc.example")
    assert one["subject"] == "Set up your SchoolFlow account"
    assert "http://localhost:3100/activate#token" in one["text"]
    assert one["reply_to"] == "office@gmc.example"


def test_the_folder_provider_makes_its_folder(tmp_path: Path) -> None:
    folder = tmp_path / "e2e" / ".mail"

    FolderProvider(folder).send(email())

    assert len(list(folder.glob("*.json"))) == 1


def test_a_reader_only_ever_sees_whole_emails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The test reads the folder while the sender writes: each email is written
    # under another name first and renamed when whole (a rename is all or nothing).
    renamed: list[tuple[str, str]] = []
    real_replace = Path.replace

    def spy(self: Path, target: Path) -> Path:
        renamed.append((self.suffix, Path(target).suffix))
        return real_replace(self, target)

    monkeypatch.setattr(Path, "replace", spy)

    FolderProvider(tmp_path).send(email())

    assert renamed == [(".part", ".json")]
    assert [f.suffix for f in tmp_path.iterdir()] == [".json"]


def settings(**changes: object) -> Settings:
    return Settings.model_construct(
        app_base_url="http://localhost:3100", email_from_domain="notify.meritiaa.com",
        email_daily_limit=95, database_url_sender=None, resend_api_key=None,
        e2e_mail_dir=None, e2e_fake_gateway=False,
    ).model_copy(update=changes)  # fmt: skip


def test_the_runner_writes_to_the_folder_when_it_is_set(tmp_path: Path) -> None:
    runner = trigger.runner_for(settings(database_url_sender=SENDER_URL, e2e_mail_dir=tmp_path))

    assert isinstance(runner, partial)  # partial(send_all, batches, provider, ...)
    provider = runner.args[1]
    assert isinstance(provider, FolderProvider)


def test_without_the_folder_the_runner_still_needs_the_resend_key() -> None:
    assert trigger.runner_for(settings(database_url_sender=SENDER_URL)) is None


# --- CHANGE K: the fake gateway ---------------------------------------------------------
CALLBACK = "http://localhost:3100/school/billing/callback"


def test_pay_returns_straight_to_the_callback_page() -> None:
    gateway = FakeGateway()

    url = gateway.initialize(
        email="ngozi.okeke@gmc.example", amount_kobo=32_100_000,
        reference="SF-GMC-0001", callback_url=CALLBACK,
    )  # fmt: skip

    parts = urlsplit(url)
    assert f"{parts.scheme}://{parts.netloc}{parts.path}" == CALLBACK
    assert parse_qs(parts.query) == {"reference": ["SF-GMC-0001"], "trxref": ["SF-GMC-0001"]}


def test_the_check_confirms_only_what_was_started() -> None:
    gateway = FakeGateway()
    gateway.initialize(
        email="ngozi.okeke@gmc.example", amount_kobo=32_100_000,
        reference="SF-GMC-0001", callback_url=CALLBACK,
    )  # fmt: skip

    verified = gateway.verify("SF-GMC-0001")

    assert (verified.status, verified.amount_kobo, verified.currency, verified.reference) == (
        "success",
        32_100_000,
        "NGN",
        "SF-GMC-0001",
    )
    assert verified.gateway_id


def test_the_check_refuses_a_payment_that_was_never_started() -> None:
    with pytest.raises(GatewayError) as refused:
        FakeGateway().verify("SF-GMC-9999")

    assert refused.value.temporary is False


def test_the_app_uses_the_fake_gateway_only_when_switched_on(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    key = SecretStr("sk_test_e2e_only_fictional")
    monkeypatch.setattr(
        processing, "get_settings", lambda: settings(paystack_secret_key=key, e2e_fake_gateway=True)
    )
    first, second = processing.real_gateway(), processing.real_gateway()
    # One gateway for the whole process: the callback's check must find the
    # payment that "Pay" started.
    assert isinstance(first, FakeGateway)
    assert first is second

    monkeypatch.setattr(
        processing,
        "get_settings",
        lambda: settings(paystack_secret_key=key, e2e_fake_gateway=False),
    )
    assert not isinstance(processing.real_gateway(), FakeGateway)
