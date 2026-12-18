from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.time import utcnow
from app.deps import CurrentUser, DbDependency, get_owned_project
from app.models import (
    ActivityLog,
    Dataset,
    DatasetColumn,
    DatasetVersion,
    Experiment,
    Project,
)
from app.schemas import ProblemDefinitionIn, ProjectCreate, ProjectOut, ProjectUpdate
from app.services import results as result_service
from app.services import workflow as workflow_service
from app.workflow_spec import STATUS_COMPLETED

router = APIRouter(prefix="/projects", tags=["projects"])


def log_activity(
    db: Session, *, user_id: int, project_id: int | None, action: str, detail: dict | None = None
) -> None:
    db.add(
        ActivityLog(
            user_id=user_id,
            project_id=project_id,
            action=action,
            detail_json=detail or {},
        )
    )
    db.commit()


def _latest_version(db: Session, project_id: int) -> DatasetVersion | None:
    return db.scalar(
        select(DatasetVersion)
        .where(DatasetVersion.project_id == project_id)
        .order_by(DatasetVersion.id.desc())
        .limit(1)
    )


def _project_summary(db: Session, project: Project) -> dict:
    workflow = workflow_service.workflow_summary(db, project)
    version = _latest_version(db, project.id)
    experiment_count = db.scalar(
        select(func.count(Experiment.id)).where(Experiment.project_id == project.id)
    )
    return {
        **ProjectOut.model_validate(project).model_dump(),
        "workflow": workflow,
        "latest_dataset": (
            {
                "version_id": version.id,
                "version_number": version.version_number,
                "rows": version.row_count,
                "columns": version.column_count,
                "filename": version.original_filename,
            }
            if version
            else None
        ),
        "experiment_count": experiment_count or 0,
    }


@router.get("")
def list_projects(
    user: CurrentUser,
    db: DbDependency,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> dict:
    total = db.scalar(select(func.count(Project.id)).where(Project.user_id == user.id)) or 0
    projects = list(
        db.scalars(
            select(Project)
            .where(Project.user_id == user.id)
            .order_by(Project.updated_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return {
        "items": [_project_summary(db, project) for project in projects],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.post("", response_model=dict, status_code=201)
def create_project(payload: ProjectCreate, user: CurrentUser, db: DbDependency) -> dict:
    project = Project(
        user_id=user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    workflow_service.ensure_workflow(db, project)
    log_activity(
        db,
        user_id=user.id,
        project_id=project.id,
        action="project.created",
        detail={"name": project.name},
    )
    return _project_summary(db, project)


@router.get("/{project_id}")
def get_project(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    project = get_owned_project(db, project_id, user.id)
    return _project_summary(db, project)


@router.patch("/{project_id}")
def update_project(
    project_id: int, payload: ProjectUpdate, user: CurrentUser, db: DbDependency
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    data = payload.model_dump(exclude_unset=True)
    if "constraints" in data:
        project.constraints_json = data.pop("constraints") or {}
    for key, value in data.items():
        setattr(project, key, value)
    project.updated_at = utcnow()
    db.commit()
    db.refresh(project)
    log_activity(db, user_id=user.id, project_id=project.id, action="project.updated", detail=[])
    return _project_summary(db, project)


@router.delete("/{project_id}")
def delete_project(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    project = get_owned_project(db, project_id, user.id)
    db.delete(project)
    db.commit()
    return {"message": "Project deleted."}


@router.get("/{project_id}/activity")
def project_activity(
    project_id: int,
    user: CurrentUser,
    db: DbDependency,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> dict:
    get_owned_project(db, project_id, user.id)
    rows = list(
        db.scalars(
            select(ActivityLog)
            .where(ActivityLog.project_id == project_id, ActivityLog.user_id == user.id)
            .order_by(ActivityLog.created_at.desc())
            .limit(limit)
        )
    )
    return {
        "items": [
            {
                "id": row.id,
                "action": row.action,
                "detail": row.detail_json,
                "created_at": row.created_at.isoformat(),
            }
            for row in rows
        ]
    }


@router.put("/{project_id}/problem-definition")
def save_problem_definition(
    project_id: int, payload: ProblemDefinitionIn, user: CurrentUser, db: DbDependency
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    version = _latest_version(db, project.id)
    if payload.target_column:
        if version is None:
            raise AppError(
                "Upload a dataset before selecting a target column.",
                code="dataset_required",
                status_code=409,
            )
        exists = db.scalar(
            select(DatasetColumn).where(
                DatasetColumn.dataset_version_id == version.id,
                DatasetColumn.name == payload.target_column,
            )
        )
        if exists is None:
            raise AppError("Target column does not exist in the dataset.", code="invalid_target")
    if (
        payload.task_type in {"regression", "classification"}
        and version
        and not payload.target_column
    ):
        raise AppError(
            "Supervised tasks require a target column.",
            code="target_required",
            status_code=400,
        )

    project.goal = payload.goal
    project.task_type = payload.task_type
    project.target_column = payload.target_column
    project.positive_label = payload.positive_label
    project.business_context = payload.business_context
    project.constraints_json = payload.constraints
    project.updated_at = utcnow()
    db.commit()

    stage = workflow_service.get_stage(db, project.id, "problem_definition")
    workflow_service.mark_stage_complete(
        db,
        stage,
        config=payload.model_dump(),
        result={"task_type": payload.task_type, "target_column": payload.target_column},
    )
    log_activity(
        db,
        user_id=user.id,
        project_id=project.id,
        action="stage.problem_definition.completed",
        detail={"task_type": payload.task_type, "target": payload.target_column},
    )
    db.refresh(project)
    return _project_summary(db, project)


@router.get("/{project_id}/datasets")
def project_datasets(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    datasets = list(
        db.scalars(
            select(Dataset).where(Dataset.project_id == project_id).order_by(Dataset.id.desc())
        )
    )
    items = []
    for dataset in datasets:
        versions = list(
            db.scalars(
                select(DatasetVersion)
                .where(DatasetVersion.dataset_id == dataset.id)
                .order_by(DatasetVersion.version_number.desc())
            )
        )
        items.append(
            {
                "id": dataset.id,
                "name": dataset.name,
                "created_at": dataset.created_at.isoformat(),
                "versions": [
                    {
                        "id": version.id,
                        "version_number": version.version_number,
                        "original_filename": version.original_filename,
                        "row_count": version.row_count,
                        "column_count": version.column_count,
                        "created_at": version.created_at.isoformat(),
                        "status": version.status,
                        "parent_version_id": version.parent_version_id,
                        "created_by_run_id": version.created_by_run_id,
                    }
                    for version in versions
                ],
            }
        )
    return {"items": items}


@router.get("/{project_id}/results")
def project_results(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    project = get_owned_project(db, project_id, user.id)
    detail = result_service.project_results(db, project)
    workflow = detail["workflow"]
    stage_status = {stage["key"]: stage["status"] for stage in workflow["stages"]}
    split = detail.get("split") or {}
    return {
        **detail,
        "project": ProjectOut.model_validate(project).model_dump(),
        "final_validation_available": (
            stage_status.get("final_validation") == STATUS_COMPLETED
        ),
        "test_set_locked": split.get("test_used_at") is not None,
    }
