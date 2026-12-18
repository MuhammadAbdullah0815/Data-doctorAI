from __future__ import annotations

import logging

from fastapi import APIRouter, Request, Response
from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import check_rate_limit
from app.deps import CurrentUser, DbDependency
from app.models import User
from app.schemas import (
    LoginRequest,
    MessageOut,
    PasswordResetConfirm,
    PasswordResetRequest,
    RegisterRequest,
    ResetRequestOut,
    UserOut,
)
from app.services import auth as auth_service
from app.services.email import send_password_reset_email

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()
logger = logging.getLogger(__name__)


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=settings.session_cookie,
        value=token,
        max_age=settings.session_days * 24 * 60 * 60,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )


def _client_key(request: Request, suffix: str) -> str:
    host = request.client.host if request.client else "unknown"
    return f"{suffix}:{host}"


@router.post("/register", response_model=UserOut)
def register(
    payload: RegisterRequest, request: Request, response: Response, db: DbDependency
) -> User:
    check_rate_limit(_client_key(request, "register"), limit=10, window_seconds=900)
    user = auth_service.register_user(
        db, email=payload.email, password=payload.password, name=payload.name
    )
    _, token = auth_service.create_session(
        db,
        user,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )
    _set_session_cookie(response, token)
    return user


@router.post("/login", response_model=UserOut)
def login(payload: LoginRequest, request: Request, response: Response, db: DbDependency) -> User:
    check_rate_limit(
        _client_key(request, f"login:{payload.email.lower()}"),
        limit=10,
        window_seconds=900,
    )
    user = auth_service.authenticate(db, email=payload.email, password=payload.password)
    _, token = auth_service.create_session(
        db,
        user,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )
    _set_session_cookie(response, token)
    return user


@router.post("/logout", response_model=MessageOut)
def logout(request: Request, response: Response, db: DbDependency) -> MessageOut:
    token = request.cookies.get(settings.session_cookie)
    if token:
        auth_service.revoke_session(db, token)
    response.delete_cookie(settings.session_cookie, path="/")
    return MessageOut(message="Logged out.")


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


@router.post("/forgot-password", response_model=ResetRequestOut)
def forgot_password(
    payload: PasswordResetRequest, request: Request, db: DbDependency
) -> ResetRequestOut:
    check_rate_limit(_client_key(request, "forgot"), limit=5, window_seconds=900)
    user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    reset_url = None
    if user is not None:
        token = auth_service.create_reset_token(db, user)
        reset_url = f"{settings.frontend_origin}/reset-password?token={token}"
        if not settings.dev_mode:
            try:
                send_password_reset_email(user.email, reset_url)
            except Exception:  # noqa: BLE001
                logger.exception("Failed to send password reset email.")
            reset_url = None
    return ResetRequestOut(
        message="If that email exists, a reset link has been generated.",
        reset_url=reset_url,
    )


@router.post("/reset-password", response_model=MessageOut)
def reset_password(payload: PasswordResetConfirm, db: DbDependency) -> MessageOut:
    auth_service.reset_password(db, payload.token, payload.password)
    return MessageOut(message="Password updated. You can sign in now.")


@router.get("/sessions")
def sessions(user: CurrentUser, db: DbDependency) -> dict:
    rows = auth_service.active_sessions(db, user.id)
    return {
        "items": [
            {
                "id": row.id,
                "created_at": row.created_at.isoformat(),
                "expires_at": row.expires_at.isoformat(),
                "user_agent": row.user_agent,
            }
            for row in rows
        ]
    }


@router.get("/config")
def public_config() -> dict:
    if not settings.dev_mode:
        raise AppError("Not found.", code="not_found", status_code=404)
    return {"dev_mode": settings.dev_mode}
