from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select

from app.deps import CurrentUser, DbDependency, get_owned_project
from app.models import DatasetColumn
from app.schemas import TargetConfirmIn
from app.services import datasets as dataset_service
from app.services import workflow as workflow_service
from app.services.storage import storage

router = APIRouter(prefix="/projects/{project_id}/datasets", tags=["datasets"])


@router.post("/upload")
def upload_dataset(
    project_id: int,
    user: CurrentUser,
    db: DbDependency,
    file: Annotated[UploadFile, File(description="CSV or XLSX file")],
    dataset_id: Annotated[int | None, Form()] = None,
    name: Annotated[str | None, Form()] = None,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    dataset, version, profile = dataset_service.upload_dataset(
        db, project, user, file, dataset_id=dataset_id, name=name
    )
    db.refresh(project)
    return {
        "dataset": {
            "id": dataset.id,
            "name": dataset.name,
            "project_id": dataset.project_id,
        },
        "version": {
            "id": version.id,
            "version_number": version.version_number,
            "original_filename": version.original_filename,
            "row_count": version.row_count,
            "column_count": version.column_count,
            "file_size": version.file_size,
            "encoding": version.encoding,
        },
        "profile": profile,
        "workflow": workflow_service.workflow_summary(db, project),
    }


@router.get("/latest")
def latest_dataset(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    version = dataset_service.latest_version(db, project_id)
    if version is None:
        return {"version": None, "profile": None}
    return dataset_service.version_profile(db, project_id, version.id)


@router.get("/versions/{version_id}")
def version_detail(project_id: int, version_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    return dataset_service.version_profile(db, project_id, version_id)


@router.get("/versions/{version_id}/preview")
def preview(
    project_id: int,
    version_id: int,
    user: CurrentUser,
    db: DbDependency,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    sort_by: str | None = None,
    sort_dir: str = "asc",
    search: str | None = None,
) -> dict:
    get_owned_project(db, project_id, user.id)
    return dataset_service.preview_version(
        db,
        project_id,
        version_id,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_dir=sort_dir,
        search=search,
    )


@router.get("/versions/{version_id}/profile")
def profile(project_id: int, version_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    return dataset_service.version_profile(db, project_id, version_id)


@router.post("/versions/{version_id}/confirm-target")
def confirm_target(
    project_id: int,
    version_id: int,
    payload: TargetConfirmIn,
    user: CurrentUser,
    db: DbDependency,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    dataset_service.confirm_target(
        db, project, version_id, payload.target_column, payload.positive_label
    )
    db.refresh(project)
    return {
        "message": "Target confirmed.",
        "project": {
            "id": project.id,
            "task_type": project.task_type,
            "target_column": project.target_column,
        },
        "workflow": workflow_service.workflow_summary(db, project),
    }


@router.get("/versions/{version_id}/columns")
def version_columns(project_id: int, version_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    version = dataset_service.get_version(db, project_id, version_id)
    columns = list(
        db.scalars(
            select(DatasetColumn)
            .where(DatasetColumn.dataset_version_id == version.id)
            .order_by(DatasetColumn.ordinal)
        )
    )
    return {
        "items": [
            {
                "name": column.name,
                "semantic_type": column.semantic_type,
                "dtype": column.dtype,
                "missing_count": column.missing_count,
                "unique_count": column.unique_count,
                "stats": column.stats_json,
            }
            for column in columns
        ]
    }


@router.get("/versions/{version_id}/download")
def download_version(project_id: int, version_id: int, user: CurrentUser, db: DbDependency):
    get_owned_project(db, project_id, user.id)
    version = dataset_service.get_version(db, project_id, version_id)
    path = storage.absolute(version.storage_path)
    return FileResponse(
        path,
        filename=version.original_filename,
        media_type="application/octet-stream",
    )
