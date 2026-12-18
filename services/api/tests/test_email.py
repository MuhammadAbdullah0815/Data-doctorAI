from __future__ import annotations

import app.api.v1.auth as auth_api
import app.services.email as email_service
from app.core.config import get_settings


class FakeSMTP:
    instances: list[FakeSMTP] = []

    def __init__(self, host: str, port: int, timeout: int | None = None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.started_tls = False
        self.credentials: tuple[str, str] | None = None
        self.message = None
        self.quit_called = False
        FakeSMTP.instances.append(self)

    def starttls(self, context=None):
        self.started_tls = True

    def login(self, username: str, password: str):
        self.credentials = (username, password)

    def send_message(self, message):
        self.message = message

    def quit(self):
        self.quit_called = True


def test_send_password_reset_email(monkeypatch):
    FakeSMTP.instances.clear()
    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)
    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_username", "mailer")
    monkeypatch.setattr(settings, "smtp_password", "secret")
    monkeypatch.setattr(settings, "smtp_from", "Data Doctor AI <no-reply@example.com>")
    monkeypatch.setattr(settings, "smtp_starttls", True)
    monkeypatch.setattr(settings, "smtp_ssl", False)

    reset_url = "https://app.example.com/reset-password?token=abc"
    email_service.send_password_reset_email("user@example.com", reset_url)

    assert len(FakeSMTP.instances) == 1
    smtp = FakeSMTP.instances[0]
    assert smtp.host == "smtp.example.com"
    assert smtp.port == 587
    assert smtp.started_tls is True
    assert smtp.credentials == ("mailer", "secret")
    assert smtp.quit_called is True
    assert smtp.message["To"] == "user@example.com"
    assert smtp.message["From"] == "Data Doctor AI <no-reply@example.com>"
    plain = smtp.message.get_body(preferencelist=("plain",)).get_content()
    assert reset_url in plain


def test_production_password_reset_sends_email(client, monkeypatch):
    client.post(
        "/api/v1/auth/register",
        json={"email": "smtp@example.com", "password": "password123", "name": "SMTP"},
    )
    client.post("/api/v1/auth/logout")
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(
        auth_api,
        "send_password_reset_email",
        lambda email, reset_url: sent.append((email, reset_url)),
    )
    monkeypatch.setattr(auth_api.settings, "dev_mode", False)

    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "smtp@example.com"})

    assert forgot.status_code == 200
    assert forgot.json()["reset_url"] is None
    assert len(sent) == 1
    assert sent[0][0] == "smtp@example.com"
    token = sent[0][1].split("token=", 1)[1]
    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "password": "newpassword123"},
    )
    assert reset.status_code == 200


def test_production_reset_email_failure_stays_generic(client, monkeypatch):
    client.post(
        "/api/v1/auth/register",
        json={"email": "smtp-fail@example.com", "password": "password123", "name": "Fail"},
    )
    client.post("/api/v1/auth/logout")
    monkeypatch.setattr(
        auth_api,
        "send_password_reset_email",
        lambda email, reset_url: (_ for _ in ()).throw(RuntimeError("SMTP unavailable")),
    )
    monkeypatch.setattr(auth_api.settings, "dev_mode", False)

    forgot = client.post(
        "/api/v1/auth/forgot-password", json={"email": "smtp-fail@example.com"}
    )

    assert forgot.status_code == 200
    assert forgot.json()["reset_url"] is None
