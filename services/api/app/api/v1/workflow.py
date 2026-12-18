from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.deps import CurrentUser, DbDependency, get_owned_project
from app.models import WorkflowRun
from app.schemas import MessageOut
from app.services import workflow as workflow_service

router = APIRouter(prefix="/projects/{project_id}/workflow", tags=["workflow"])


@router.get("")
def get_workflow(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    project = get_owned_project(db, project_id, user.id)
    return workflow_service.workflow_summary(db, project)


@router.get("/stages/{stage_key}")
def get_stage(project_id: int, stage_key: str, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    stage = workflow_service.get_stage(db, project_id, stage_key)
    return workflow_service.stage_summary(db, stage)


@router.post("/stages/{stage_key}/approve", response_model=MessageOut)
def approve_stage(
    project_id: int, stage_key: str, user: CurrentUser, db: DbDependency
) -> MessageOut:
    get_owned_project(db, project_id, user.id)
    stage = workflow_service.get_stage(db, project_id, stage_key)
    workflow_service.approve_stage(db, stage, user)
    return MessageOut(message="Stage approved.")


@router.get("/history")
def stage_history(
    project_id: int,
    user: CurrentUser,
    db: DbDependency,
    stage_key: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> dict:
    get_owned_project(db, project_id, user.id)
    query = select(WorkflowRun).where(WorkflowRun.project_id == project_id)
    if stage_key:
        query = query.where(WorkflowRun.stage_key == stage_key)
    runs = list(db.scalars(query.order_by(WorkflowRun.id.desc()).limit(limit)))
    return {
        "items": [
            {
                "id": run.id,
                "stage_key": run.stage_key,
                "run_number": run.run_number,
                "status": run.status,
                "config": run.config_json,
                "seed": run.seed,
                "error": run.error,
                "result": run.result_json,
                "started_at": run.started_at.isoformat() if run.started_at else None,
                "finished_at": run.finished_at.isoformat() if run.finished_at else None,
            }
            for run in runs
        ]
    }
