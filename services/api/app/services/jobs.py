from __future__ import annotations

import traceback
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import SessionLocal
from app.core.errors import AppError
from app.core.time import utcnow
from app.models import Job, WorkflowRun
from app.services import workflow as workflow_service
from app.workflow_spec import STATUS_FAILED

JOB_PENDING = "pending"
JOB_QUEUED = "queued"
JOB_RUNNING = "running"
JOB_COMPLETED = "completed"
JOB_FAILED = "failed"
JOB_CANCELLED = "cancelled"

ProgressCallback = Callable[[int, str], None]
JobHandler = Callable[[Session, Job, ProgressCallback], dict[str, Any]]

_executor: ThreadPoolExecutor | None = None


class JobCancelled(Exception):
    pass


def get_executor() -> ThreadPoolExecutor:
    global _executor
    if _executor is None:
        _executor = ThreadPoolExecutor(
            max_workers=get_settings().job_workers, thread_name_prefix="dd-job"
        )
    return _executor


def create_job(
    db: Session,
    *,
    user_id: int,
    job_type: str,
    project_id: int | None = None,
    stage_key: str | None = None,
    workflow_run_id: int | None = None,
) -> Job:
    external = get_settings().job_mode.strip().lower() == "external"
    job = Job(
        user_id=user_id,
        project_id=project_id,
        job_type=job_type,
        stage_key=stage_key,
        workflow_run_id=workflow_run_id,
        status=JOB_PENDING if external else JOB_QUEUED,
        message="Preparing" if external else "Queued",
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def enqueue_job(job_id: int, handler: JobHandler) -> None:
    if get_settings().job_mode.strip().lower() == "external":
        db = SessionLocal()
        try:
            job = db.get(Job, job_id)
            if job is not None and job.status == JOB_PENDING:
                job.status = JOB_QUEUED
                job.message = "Queued"
                db.commit()
        finally:
            db.close()
        return
    get_executor().submit(_execute_job, job_id, handler)


def resolve_job_handler(db: Session, job: Job) -> JobHandler | None:
    if job.job_type == "model_training":
        from app.models import TrainingRun
        from app.services import modeling

        training_run = db.scalar(select(TrainingRun).where(TrainingRun.job_id == job.id))
        if training_run is None:
            return None
        training_run_id = training_run.id
        return lambda session, job_record, progress: modeling.run_training_job(
            session, job_record, progress, training_run_id
        )

    if job.job_type == "hyperparameter_tuning":
        from app.models import TuningRun
        from app.services import tuning

        tuning_run = db.scalar(select(TuningRun).where(TuningRun.job_id == job.id))
        if tuning_run is None:
            return None
        tuning_run_id = tuning_run.id
        return lambda session, job_record, progress: tuning.run_tuning_job(
            session, job_record, progress, tuning_run_id
        )

    if job.job_type == "final_validation":
        from app.models import TrainingRun, WorkflowRun
        from app.services import final_validation

        workflow_run = (
            db.get(WorkflowRun, job.workflow_run_id) if job.workflow_run_id else None
        )
        config = workflow_run.config_json if workflow_run else {}
        experiment_id = config.get("experiment_id")
        training_run_id = config.get("training_run_id")
        if experiment_id is None or training_run_id is None or job.project_id is None:
            return None
        training_run = db.get(TrainingRun, int(training_run_id))
        if training_run is None:
            return None
        project_id = job.project_id
        return lambda session, job_record, progress: final_validation.run_final_validation_job(
            session,
            job_record,
            progress,
            project_id,
            int(experiment_id),
            training_run.id,
            training_run.split_id,
            bool(config.get("confirm_test_reuse")),
        )

    return None


def process_next_queued_job() -> bool:
    db = SessionLocal()
    try:
        job = db.scalar(
            select(Job).where(Job.status == JOB_QUEUED).order_by(Job.id).limit(1)
        )
        if job is None:
            return False
        job_id = job.id
        handler = resolve_job_handler(db, job)
        if handler is None:
            detail = f"No worker handler registered for job type {job.job_type}."
            job.status = JOB_FAILED
            job.error = detail
            job.message = "Failed"
            job.finished_at = utcnow()
            _append_log(job, detail)
            db.commit()
            if job.workflow_run_id:
                workflow_service.fail_run(db, job.workflow_run_id, detail)
            return True
    finally:
        db.close()
    _execute_job(job_id, handler)
    return True


def _append_log(job: Job, text: str) -> None:
    current = job.logs or ""
    job.logs = (current + ("\n" if current else "") + text)[-100_000:]


def _execute_job(job_id: int, handler: JobHandler) -> None:
    db = SessionLocal()
    job = db.get(Job, job_id)
    if job is None:
        db.close()
        return
    try:
        if job.status == JOB_CANCELLED:
            return
        job.status = JOB_RUNNING
        job.started_at = utcnow()
        job.progress = 1
        job.message = "Starting"
        _append_log(job, "Job started.")
        db.commit()

        def progress(value: int, message: str) -> None:
            db.refresh(job)
            if job.cancel_requested:
                raise JobCancelled("Job cancelled by user.")
            job.progress = max(0, min(99, int(value)))
            job.message = message[:500]
            _append_log(job, message)
            db.commit()

        result = handler(db, job, progress) or {}
        db.refresh(job)
        job.status = JOB_COMPLETED
        job.progress = 100
        job.message = "Completed"
        job.result_json = result
        job.finished_at = utcnow()
        _append_log(job, "Job completed.")
        db.commit()

        if job.workflow_run_id:
            run = db.get(WorkflowRun, job.workflow_run_id)
            if run is not None and run.status != "completed":
                workflow_service.finish_run(
                    db,
                    run,
                    status="completed",
                    result=result,
                    output_dataset_version_id=result.get("output_dataset_version_id"),
                )
    except JobCancelled as exc:
        db.rollback()
        job = db.get(Job, job_id)
        if job is not None:
            job.status = JOB_CANCELLED
            job.error = str(exc)
            job.message = "Cancelled"
            job.finished_at = utcnow()
            _append_log(job, str(exc))
            db.commit()
            if job.workflow_run_id:
                workflow_service.fail_run(db, job.workflow_run_id, str(exc))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        job = db.get(Job, job_id)
        detail = f"{type(exc).__name__}: {exc}"
        if job is not None:
            job.status = JOB_FAILED
            job.error = detail
            job.message = "Failed"
            job.finished_at = utcnow()
            _append_log(job, traceback.format_exc()[-8000:])
            db.commit()
            if job.workflow_run_id:
                workflow_service.fail_run(db, job.workflow_run_id, detail)
    finally:
        db.close()


def get_job(db: Session, job_id: int, user_id: int) -> Job:
    job = db.get(Job, job_id)
    if job is None or job.user_id != user_id:
        raise AppError("Job not found.", code="job_not_found", status_code=404)
    return job


def cancel_job(db: Session, job_id: int, user_id: int) -> Job:
    job = get_job(db, job_id, user_id)
    if job.status in (JOB_COMPLETED, JOB_FAILED, JOB_CANCELLED):
        return job
    job.cancel_requested = True
    job.message = "Cancellation requested"
    db.commit()
    db.refresh(job)
    return job


def recover_interrupted_jobs() -> None:
    db = SessionLocal()
    try:
        statuses = [JOB_RUNNING]
        if get_settings().job_mode.strip().lower() != "external":
            statuses.append(JOB_QUEUED)
        jobs = list(db.scalars(select(Job).where(Job.status.in_(statuses))))
        if get_settings().job_mode.strip().lower() == "external":
            stale_pending = select(Job).where(
                Job.status == JOB_PENDING, Job.created_at < utcnow() - timedelta(minutes=10)
            )
            jobs.extend(db.scalars(stale_pending))
        for job in jobs:
            job.status = JOB_FAILED
            job.error = "Interrupted by server restart."
            job.message = "Interrupted"
            job.finished_at = utcnow()
            if job.workflow_run_id:
                run = db.get(WorkflowRun, job.workflow_run_id)
                if run is not None and run.status == "running":
                    workflow_service.finish_run(
                        db, run, status=STATUS_FAILED, error="Interrupted by server restart."
                    )
        db.commit()
    finally:
        db.close()


def shutdown_jobs() -> None:
    global _executor
    if _executor is not None:
        _executor.shutdown(wait=False, cancel_futures=True)
        _executor = None
