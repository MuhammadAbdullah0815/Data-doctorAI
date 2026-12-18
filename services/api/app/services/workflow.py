from __future__ import annotations

import hashlib
import json
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.time import utcnow
from app.models import Project, User, WorkflowDependency, WorkflowRun, WorkflowStage
from app.workflow_spec import (
    ACTIVE_STATUSES,
    STAGE_BY_KEY,
    STAGE_DEFINITIONS,
    STATUS_COMPLETED,
    STATUS_FAILED,
    STATUS_IN_PROGRESS,
    STATUS_NEEDS_REVIEW,
    STATUS_NOT_STARTED,
    STATUS_READY,
    STATUS_STALE,
)


def stable_hash(value: Any) -> str:
    raw = json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def ensure_workflow(db: Session, project: Project) -> list[WorkflowStage]:
    stages = list(
        db.scalars(
            select(WorkflowStage)
            .where(WorkflowStage.project_id == project.id)
            .order_by(WorkflowStage.position)
        )
    )
    if stages:
        return stages

    by_key: dict[str, WorkflowStage] = {}
    for definition in STAGE_DEFINITIONS:
        stage = WorkflowStage(
            project_id=project.id,
            stage_key=definition["key"],
            position=definition["position"],
            status=STATUS_READY if not definition["depends_on"] else STATUS_NOT_STARTED,
            config_json={},
        )
        db.add(stage)
        by_key[definition["key"]] = stage
    db.flush()

    for definition in STAGE_DEFINITIONS:
        stage = by_key[definition["key"]]
        for dependency_key in definition["depends_on"]:
            db.add(
                WorkflowDependency(
                    stage_id=stage.id,
                    depends_on_stage_id=by_key[dependency_key].id,
                )
            )
    db.commit()
    return list(db.scalars(select(WorkflowStage).where(WorkflowStage.project_id == project.id)))


def get_stage(db: Session, project_id: int, stage_key: str) -> WorkflowStage:
    stage = db.scalar(
        select(WorkflowStage).where(
            WorkflowStage.project_id == project_id, WorkflowStage.stage_key == stage_key
        )
    )
    if stage is None:
        raise AppError("Workflow stage not found.", code="stage_not_found", status_code=404)
    return stage


def dependencies_of(db: Session, stage: WorkflowStage) -> list[WorkflowStage]:
    dependency_ids = list(
        db.scalars(
            select(WorkflowDependency.depends_on_stage_id).where(
                WorkflowDependency.stage_id == stage.id
            )
        )
    )
    if not dependency_ids:
        return []
    return list(
        db.scalars(
            select(WorkflowStage)
            .where(WorkflowStage.id.in_(dependency_ids))
            .order_by(WorkflowStage.position)
        )
    )


def dependents_of(db: Session, stage: WorkflowStage) -> list[WorkflowStage]:
    dependent_ids = list(
        db.scalars(
            select(WorkflowDependency.stage_id).where(
                WorkflowDependency.depends_on_stage_id == stage.id
            )
        )
    )
    if not dependent_ids:
        return []
    return list(db.scalars(select(WorkflowStage).where(WorkflowStage.id.in_(dependent_ids))))


def prerequisites_ok(db: Session, stage: WorkflowStage) -> tuple[bool, list[str]]:
    missing = [s.stage_key for s in dependencies_of(db, stage) if s.status != STATUS_COMPLETED]
    return (not missing, missing)


def validate_prerequisites(db: Session, project_id: int, stage_key: str) -> WorkflowStage:
    stage = get_stage(db, project_id, stage_key)
    if stage.status == STATUS_STALE:
        raise AppError(
            "This stage is stale because an upstream result changed. Rerun upstream stages first.",
            code="stage_stale",
            status_code=409,
        )
    ok, missing = prerequisites_ok(db, stage)
    if not ok:
        raise AppError(
            "Required upstream stages are not complete.",
            code="prerequisites_incomplete",
            status_code=409,
            details={"missing": missing},
        )
    return stage


def next_run_number(db: Session, stage: WorkflowStage) -> int:
    current = db.scalar(
        select(func.max(WorkflowRun.run_number)).where(WorkflowRun.stage_id == stage.id)
    )
    return (current or 0) + 1


def create_run(
    db: Session,
    stage: WorkflowStage,
    *,
    config: dict | None = None,
    input_dataset_version_id: int | None = None,
    seed: int | None = None,
    job_id: int | None = None,
    status: str = STATUS_IN_PROGRESS,
) -> WorkflowRun:
    run = WorkflowRun(
        project_id=stage.project_id,
        stage_id=stage.id,
        stage_key=stage.stage_key,
        run_number=next_run_number(db, stage),
        status=status,
        input_dataset_version_id=input_dataset_version_id,
        config_json=config or {},
        config_hash=stable_hash(config or {}),
        seed=seed,
        job_id=job_id,
        started_at=utcnow(),
    )
    db.add(run)
    stage.status = STATUS_IN_PROGRESS
    db.commit()
    db.refresh(run)
    return run


def _propagate_stale(db: Session, stage: WorkflowStage, visited: set[int] | None = None) -> None:
    visited = visited or set()
    if stage.id in visited:
        return
    visited.add(stage.id)
    for dependent in dependents_of(db, stage):
        if dependent.status in ACTIVE_STATUSES or dependent.status == STATUS_READY:
            dependent.status = STATUS_STALE
        _propagate_stale(db, dependent, visited)


def _unblock_dependents(db: Session, stage: WorkflowStage) -> None:
    for dependent in dependents_of(db, stage):
        if dependent.status in (STATUS_NOT_STARTED, STATUS_READY):
            ok, _ = prerequisites_ok(db, dependent)
            dependent.status = STATUS_READY if ok else STATUS_NOT_STARTED
        elif dependent.status in ACTIVE_STATUSES:
            dependent.status = STATUS_STALE
            _propagate_stale(db, dependent)


def finish_run(
    db: Session,
    run: WorkflowRun,
    *,
    status: str = STATUS_COMPLETED,
    result: dict | None = None,
    output_dataset_version_id: int | None = None,
    logs: str | None = None,
    error: str | None = None,
) -> WorkflowRun:
    run.status = status
    run.result_json = result or run.result_json or {}
    if output_dataset_version_id:
        run.output_dataset_version_id = output_dataset_version_id
    if logs:
        run.logs = (run.logs or "") + logs
    if error:
        run.error = error
    run.finished_at = utcnow()

    stage = db.get(WorkflowStage, run.stage_id)
    if stage is None:
        raise AppError("Workflow stage not found.", code="stage_not_found", status_code=404)

    if status == STATUS_COMPLETED:
        stage.status = STATUS_COMPLETED
        stage.latest_run_id = run.id
        stage.config_json = run.config_json or {}
        stage.config_hash = run.config_hash
        stage.updated_at = utcnow()
        _unblock_dependents(db, stage)
    else:
        stage.status = STATUS_FAILED
        stage.updated_at = utcnow()
    db.commit()
    db.refresh(run)
    return run


def fail_run(db: Session, run_id: int, error: str) -> WorkflowRun | None:
    run = db.get(WorkflowRun, run_id)
    if run is None:
        return None
    return finish_run(db, run, status=STATUS_FAILED, error=error)


def mark_needs_review(db: Session, stage: WorkflowStage) -> None:
    stage.status = STATUS_NEEDS_REVIEW
    db.commit()


def approve_stage(db: Session, stage: WorkflowStage, user: User) -> WorkflowStage:
    stage.approved_at = utcnow()
    stage.approved_by = user.id
    if stage.status == STATUS_NEEDS_REVIEW:
        stage.status = STATUS_READY
    db.commit()
    db.refresh(stage)
    return stage


def stage_summary(db: Session, stage: WorkflowStage) -> dict:
    ok, missing = prerequisites_ok(db, stage)
    latest = db.get(WorkflowRun, stage.latest_run_id) if stage.latest_run_id else None
    return {
        "id": stage.id,
        "key": stage.stage_key,
        "title": STAGE_BY_KEY.get(stage.stage_key, {}).get("title", stage.stage_key),
        "position": stage.position,
        "description": STAGE_BY_KEY.get(stage.stage_key, {}).get("description", ""),
        "status": stage.status,
        "prerequisites_met": ok,
        "missing_prerequisites": missing,
        "config": stage.config_json or {},
        "approved_at": stage.approved_at.isoformat() if stage.approved_at else None,
        "latest_run": (
            {
                "id": latest.id,
                "number": latest.run_number,
                "status": latest.status,
                "started_at": latest.started_at.isoformat() if latest.started_at else None,
                "finished_at": latest.finished_at.isoformat() if latest.finished_at else None,
                "error": latest.error,
            }
            if latest
            else None
        ),
        "updated_at": stage.updated_at.isoformat() if stage.updated_at else None,
    }


def workflow_summary(db: Session, project: Project) -> dict:
    stages = ensure_workflow(db, project)
    stages = sorted(stages, key=lambda s: s.position)
    completed = sum(1 for s in stages if s.status == STATUS_COMPLETED)
    current = next(
        (s for s in stages if s.status in (STATUS_READY, STATUS_IN_PROGRESS, STATUS_NEEDS_REVIEW)),
        next((s for s in stages if s.status != STATUS_COMPLETED), stages[-1]),
    )
    return {
        "stages": [stage_summary(db, stage) for stage in stages],
        "completed": completed,
        "total": len(stages),
        "progress": round((completed / len(stages)) * 100),
        "current_stage": current.stage_key if current else None,
    }


def latest_completed_run(db: Session, project_id: int, stage_key: str) -> WorkflowRun | None:
    stage = get_stage(db, project_id, stage_key)
    if stage.latest_run_id:
        run = db.get(WorkflowRun, stage.latest_run_id)
        if run and run.status == STATUS_COMPLETED:
            return run
    return None


def mark_stage_complete(
    db: Session,
    stage: WorkflowStage,
    *,
    config: dict,
    result: dict | None = None,
    input_dataset_version_id: int | None = None,
    output_dataset_version_id: int | None = None,
    seed: int | None = None,
) -> WorkflowRun:
    run = create_run(
        db,
        stage,
        config=config,
        input_dataset_version_id=input_dataset_version_id,
        seed=seed,
    )
    return finish_run(
        db,
        run,
        status=STATUS_COMPLETED,
        result=result,
        output_dataset_version_id=output_dataset_version_id,
    )


def time_now() -> datetime:
    return utcnow()
