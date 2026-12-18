from __future__ import annotations

import html
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import get_settings


def send_password_reset_email(to_email: str, reset_url: str) -> None:
    settings = get_settings()
    host = (settings.smtp_host or "").strip()
    if not host:
        raise RuntimeError("SMTP_HOST is not configured.")
    sender = (settings.smtp_from or settings.smtp_username or "no-reply@localhost").strip()
    username = (settings.smtp_username or "").strip() or None
    password = settings.smtp_password or ""

    message = EmailMessage()
    message["Subject"] = "Reset your Data Doctor AI password"
    message["From"] = sender
    message["To"] = to_email
    message.set_content(
        "\n".join(
            [
                "A password reset was requested for your Data Doctor AI account.",
                "",
                f"Reset your password: {reset_url}",
                "",
                f"This link expires in {settings.reset_token_minutes} minutes.",
                "If you did not request this, you can ignore this email.",
            ]
        )
    )
    safe_url = html.escape(reset_url, quote=True)
    message.add_alternative(
        f"""
        <html>
          <body style="font-family: sans-serif; color: #1f2937; line-height: 1.5;">
            <h2>Reset your Data Doctor AI password</h2>
            <p>A password reset was requested for your account.</p>
            <p><a href="{safe_url}">Reset your password</a></p>
            <p>This link expires in {settings.reset_token_minutes} minutes.</p>
            <p>If you did not request this, you can ignore this email.</p>
          </body>
        </html>
        """,
        subtype="html",
    )

    context = ssl.create_default_context()
    if settings.smtp_ssl:
        server: smtplib.SMTP = smtplib.SMTP_SSL(
            host,
            settings.smtp_port,
            timeout=settings.smtp_timeout,
            context=context,
        )
    else:
        server = smtplib.SMTP(host, settings.smtp_port, timeout=settings.smtp_timeout)
    try:
        if not settings.smtp_ssl and settings.smtp_starttls:
            server.starttls(context=context)
        if username:
            server.login(username, password)
        server.send_message(message)
    finally:
        try:
            server.quit()
        except Exception:  # noqa: BLE001
            pass
