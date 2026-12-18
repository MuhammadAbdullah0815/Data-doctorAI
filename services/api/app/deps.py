from __future__ import annotations

from typing import Annotated

from fastapi import Cookie, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.errors import AppError
from app.models import Project, User
from app.services import auth as auth_service

DbDependency = Annotated[Session, Depends(get_db)]


def get_current_user(
    request: Request,
    db: DbDependency,
    session_token: Annotated[str | None, Cookie(alias=get_settings().session_cookie)] = None,
) -> User:
    if not session_token:
        raise AppError("Authentication required.", code="not_authenticated", status_code=401)
    session = auth_service.get_session(db, session_token)
    if session is None:
        raise AppError("Session expired or invalid.", code="invalid_session", status_code=401)
    user = db.get(User, session.user_id)
    if user is None:
        raise AppError("Account not found.", code="user_not_found", status_code=401)
    request.state.user = user
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_owned_project(db: Session, project_id: int, user_id: int) -> Project:
    project = db.get(Project, project_id)
    if project is None or project.user_id != user_id:
        raise AppError("Project not found.", code="project_not_found", status_code=404)
    return project
