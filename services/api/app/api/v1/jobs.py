from __future__ import annotations

from fastapi import APIRouter

from app.deps import CurrentUser, DbDependency
from app.schemas import JobOut
from app.services import jobs as job_service

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: int, user: CurrentUser, db: DbDependency):
    return job_service.get_job(db, job_id, user.id)


@router.get("/{job_id}/logs")
def get_job_logs(job_id: int, user: CurrentUser, db: DbDependency) -> dict:
    job = job_service.get_job(db, job_id, user.id)
    return {
        "id": job.id,
        "status": job.status,
        "progress": job.progress,
        "message": job.message,
        "logs": job.logs or "",
        "error": job.error,
    }


@router.post("/{job_id}/cancel", response_model=JobOut)
def cancel_job(job_id: int, user: CurrentUser, db: DbDependency):
    return job_service.cancel_job(db, job_id, user.id)
