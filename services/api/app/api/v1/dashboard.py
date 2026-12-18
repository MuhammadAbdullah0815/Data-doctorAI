from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import func, select

from app.core.security import hash_password, verify_password
from app.deps import CurrentUser, DbDependency
from app.models import (
    ActivityLog,
    Dataset,
    Experiment,
    Project,
    TrainingRun,
    UsageRecord,
    User,
)
from app.schemas import MessageOut, UserOut

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard")
def dashboard(user: CurrentUser, db: DbDependency) -> dict:
    project_count = db.scalar(select(func.count(Project.id)).where(Project.user_id == user.id)) or 0
    dataset_count = (
        db.scalar(
            select(func.count(Dataset.id))
            .join(Project, Project.id == Dataset.project_id)
            .where(Project.user_id == user.id)
        )
        or 0
    )
    experiment_count = (
        db.scalar(
            select(func.count(Experiment.id))
            .join(Project, Project.id == Experiment.project_id)
            .where(Project.user_id == user.id)
        )
        or 0
    )
    training_count = (
        db.scalar(
            select(func.count(TrainingRun.id))
            .join(Project, Project.id == TrainingRun.project_id)
            .where(Project.user_id == user.id, TrainingRun.status == "completed")
        )
        or 0
    )
    recent_projects = list(
        db.scalars(
            select(Project)
            .where(Project.user_id == user.id)
            .order_by(Project.updated_at.desc())
            .limit(5)
        )
    )
    activity = list(
        db.scalars(
            select(ActivityLog)
            .where(ActivityLog.user_id == user.id)
            .order_by(ActivityLog.created_at.desc())
            .limit(10)
        )
    )
    return {
        "counts": {
            "projects": project_count,
            "datasets": dataset_count,
            "experiments": experiment_count,
            "trained_models": training_count,
        },
        "recent_projects": [
            {
                "id": project.id,
                "name": project.name,
                "task_type": project.task_type,
                "updated_at": project.updated_at.isoformat(),
            }
            for project in recent_projects
        ],
        "activity": [
            {
                "id": row.id,
                "project_id": row.project_id,
                "action": row.action,
                "detail": row.detail_json,
                "created_at": row.created_at.isoformat(),
            }
            for row in activity
        ],
    }


@router.get("/settings/profile", response_model=UserOut)
def profile(user: CurrentUser) -> User:
    return user


@router.patch("/settings/profile", response_model=UserOut)
def update_profile(payload: dict, user: CurrentUser, db: DbDependency) -> User:
    name = payload.get("name")
    if name:
        user.name = str(name).strip()[:120]
        db.commit()
        db.refresh(user)
    return user


@router.post("/settings/password", response_model=MessageOut)
def change_password(payload: dict, user: CurrentUser, db: DbDependency) -> MessageOut:
    from app.core.errors import AppError

    current = str(payload.get("current_password", ""))
    new_password = str(payload.get("new_password", ""))
    if len(new_password) < 8:
        raise AppError("New password must be at least 8 characters.", code="weak_password")
    if not verify_password(current, user.password_hash):
        raise AppError("Current password is incorrect.", code="invalid_password", status_code=400)
    user.password_hash = hash_password(new_password)
    db.commit()
    return MessageOut(message="Password changed.")


@router.get("/settings/usage")
def usage(user: CurrentUser, db: DbDependency) -> dict:
    rows = list(
        db.scalars(
            select(UsageRecord)
            .where(UsageRecord.user_id == user.id)
            .order_by(UsageRecord.created_at.desc())
            .limit(50)
        )
    )
    totals: dict[str, float] = {}
    for row in rows:
        totals[row.kind] = totals.get(row.kind, 0) + row.quantity
    return {
        "totals": totals,
        "recent": [
            {
                "id": row.id,
                "kind": row.kind,
                "quantity": row.quantity,
                "detail": row.detail_json,
                "created_at": row.created_at.isoformat(),
            }
            for row in rows
        ],
    }
