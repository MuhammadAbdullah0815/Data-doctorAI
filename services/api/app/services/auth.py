from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import hash_password, new_token, token_hash, verify_password
from app.core.time import days_from_now, minutes_from_now, utcnow
from app.models import PasswordResetToken, Session, User


def normalize_email(email: str) -> str:
    return email.strip().lower()


def register_user(db: DbSession, *, email: str, password: str, name: str) -> User:
    normalized = normalize_email(email)
    existing = db.scalar(select(User).where(User.email == normalized))
    if existing:
        raise AppError(
            "An account with this email already exists.",
            code="email_in_use",
            status_code=409,
        )
    user = User(email=normalized, password_hash=hash_password(password), name=name.strip())
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate(db: DbSession, *, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == normalize_email(email)))
    if user is None or not verify_password(password, user.password_hash):
        raise AppError("Invalid email or password.", code="invalid_credentials", status_code=401)
    return user


def create_session(
    db: DbSession,
    user: User,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[Session, str]:
    token = new_token()
    session = Session(
        user_id=user.id,
        token_hash=token_hash(token),
        expires_at=days_from_now(get_settings().session_days),
        user_agent=(user_agent or "")[:500] or None,
        ip_address=(ip_address or "")[:64] or None,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session, token


def get_session(db: DbSession, token: str) -> Session | None:
    session = db.scalar(select(Session).where(Session.token_hash == token_hash(token)))
    if session is None:
        return None
    if session.revoked_at is not None or session.expires_at <= utcnow():
        return None
    return session


def revoke_session(db: DbSession, token: str) -> None:
    session = db.scalar(select(Session).where(Session.token_hash == token_hash(token)))
    if session is not None and session.revoked_at is None:
        session.revoked_at = utcnow()
        db.commit()


def create_reset_token(db: DbSession, user: User) -> str:
    token = new_token()
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash(token),
            expires_at=minutes_from_now(get_settings().reset_token_minutes),
        )
    )
    db.commit()
    return token


def reset_password(db: DbSession, token: str, password: str) -> User:
    record = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash(token))
    )
    if record is None or record.used_at is not None or record.expires_at <= utcnow():
        raise AppError(
            "This reset link is invalid or has expired.",
            code="invalid_reset_token",
            status_code=400,
        )
    user = db.get(User, record.user_id)
    if user is None:
        raise AppError("Account not found.", code="user_not_found", status_code=404)
    user.password_hash = hash_password(password)
    record.used_at = utcnow()
    db.query(Session).filter(Session.user_id == user.id).delete()
    db.commit()
    db.refresh(user)
    return user


def active_sessions(db: DbSession, user_id: int) -> list[Session]:
    return list(
        db.scalars(
            select(Session).where(
                Session.user_id == user_id,
                Session.revoked_at.is_(None),
                Session.expires_at > utcnow(),
            )
        )
    )


def session_expiry() -> datetime:
    return days_from_now(get_settings().session_days)
