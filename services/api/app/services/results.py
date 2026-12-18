from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (
    DatasetSplit,
    Experiment,
    FeatureConfiguration,
    ModelArtifact,
    Project,
    Report,
    TrainingRun,
    TuningRun,
    WorkflowRun,
)
from app.services import datasets as dataset_service
from app.services import experiments as experiment_service
from app.services import splits as split_service
from app.services import workflow as workflow_service
from app.services.storage import storage


def list_reports(db: Session, project_id: int) -> list[dict[str, Any]]:
    reports = list(
        db.scalars(
            select(Report)
            .where(Report.project_id == project_id)
            .order_by(Report.id.desc())
        )
    )
    return [
        {
            "id": report.id,
            "stage_key": report.stage_key,
            "kind": report.kind,
            "title": report.title,
            "filename": report.path.rsplit("/", 1)[-1],
            "size": storage.file_size(report.path) if _exists(report.path) else 0,
            "created_at": report.created_at.isoformat(),
            "download_url": f"/api/v1/projects/{project_id}/reports/{report.id}/download",
        }
        for report in reports
    ]


def _exists(path: str) -> bool:
    try:
        return storage.absolute(path).exists()
    except AppError:
        return False


def get_report(db: Session, project_id: int, report_id: int) -> Report:
    report = db.get(Report, report_id)
    if report is None or report.project_id != project_id:
        raise AppError("Report not found.", code="report_not_found", status_code=404)
    return report


def get_artifact(db: Session, project_id: int, artifact_id: int) -> ModelArtifact:
    artifact = db.get(ModelArtifact, artifact_id)
    if artifact is None or artifact.project_id != project_id:
        raise AppError("Artifact not found.", code="artifact_not_found", status_code=404)
    if not _exists(artifact.path):
        raise AppError(
            "The stored artifact file is missing.",
            code="artifact_file_missing",
            status_code=404,
        )
    return artifact


def artifact_descriptor(project_id: int, artifact: ModelArtifact | None) -> dict[str, Any] | None:
    if artifact is None:
        return None
    return {
        "id": artifact.id,
        "kind": artifact.kind,
        "filename": artifact.filename,
        "size": artifact.size,
        "sha256": artifact.sha256,
        "created_at": artifact.created_at.isoformat(),
        "download_url": f"/api/v1/projects/{project_id}/artifacts/{artifact.id}/download",
    }


def artifact_for_training_run(
    db: Session, project_id: int, training_run_id: int, kind: str
) -> ModelArtifact | None:
    return db.scalar(
        select(ModelArtifact)
        .where(
            ModelArtifact.project_id == project_id,
            ModelArtifact.training_run_id == training_run_id,
            ModelArtifact.kind == kind,
        )
        .order_by(ModelArtifact.id.desc())
    )


def training_run_detail(
    db: Session, project_id: int, training_run_id: int
) -> dict[str, Any]:
    run = db.get(TrainingRun, training_run_id)
    if run is None or run.project_id != project_id:
        raise AppError("Training run not found.", code="training_run_not_found", status_code=404)
    experiment = db.get(Experiment, run.experiment_id)
    metrics = run.metrics_json or {}
    return {
        "id": run.id,
        "experiment_id": run.experiment_id,
        "experiment_name": experiment.name if experiment else None,
        "algorithm_key": experiment.algorithm_key if experiment else None,
        "status": run.status,
        "seed": run.seed,
        "metrics": metrics.get("metrics", {}),
        "primary_metric": metrics.get("primary_metric", {}),
        "classes": run.classes_json,
        "confusion_matrix": metrics.get("confusion_matrix"),
        "classification_report": metrics.get("classification_report", []),
        "figures": metrics.get("figures", {}),
        "feature_importance": metrics.get("feature_importance", []),
        "feature_names": run.feature_names_json or [],
        "warnings": metrics.get("warnings", []),
        "model_path": run.model_path,
        "validation_predictions_path": run.validation_predictions_path,
        "test_predictions_path": run.test_predictions_path,
        "artifacts": {
            "model": artifact_descriptor(
                project_id, artifact_for_training_run(db, project_id, run.id, "model")
            ),
            "validation_predictions": artifact_descriptor(
                project_id,
                artifact_for_training_run(db, project_id, run.id, "validation_predictions"),
            ),
            "test_predictions": artifact_descriptor(
                project_id,
                artifact_for_training_run(db, project_id, run.id, "test_predictions"),
            ),
        },
        "error": run.error,
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "finished_at": run.finished_at.isoformat() if run.finished_at else None,
    }


def list_training_runs(db: Session, project_id: int) -> list[dict[str, Any]]:
    runs = list(
        db.scalars(
            select(TrainingRun)
            .where(TrainingRun.project_id == project_id)
            .order_by(TrainingRun.id.desc())
            .limit(50)
        )
    )
    items = []
    for run in runs:
        experiment = db.get(Experiment, run.experiment_id)
        items.append(
            {
                "id": run.id,
                "experiment_id": run.experiment_id,
                "experiment_name": experiment.name if experiment else None,
                "algorithm_key": experiment.algorithm_key if experiment else None,
                "status": run.status,
                "metrics": (run.metrics_json or {}).get("metrics", {}),
                "primary_metric": (run.metrics_json or {}).get("primary_metric", {}),
                "created_at": run.created_at.isoformat(),
                "finished_at": run.finished_at.isoformat() if run.finished_at else None,
            }
        )
    return items


def tuning_run_detail(db: Session, project_id: int, tuning_run_id: int) -> dict[str, Any]:
    run = db.get(TuningRun, tuning_run_id)
    if run is None or run.project_id != project_id:
        raise AppError("Tuning run not found.", code="tuning_run_not_found", status_code=404)
    experiment = db.get(Experiment, run.experiment_id)
    tuned_run = db.scalar(
        select(TrainingRun)
        .where(
            TrainingRun.experiment_id == run.experiment_id,
            TrainingRun.run_id == run.run_id,
        )
        .order_by(TrainingRun.id.desc())
    )
    return {
        "id": run.id,
        "experiment_id": run.experiment_id,
        "experiment_name": experiment.name if experiment else None,
        "status": run.status,
        "search_config": run.search_config_json,
        "best_params": run.best_params_json,
        "best_score": run.best_score,
        "trials": run.trials_json,
        "error": run.error,
        "tuned_training_run_id": tuned_run.id if tuned_run else None,
        "finished_at": run.finished_at.isoformat() if run.finished_at else None,
    }


def project_results(db: Session, project: Project) -> dict[str, Any]:
    workflow = workflow_service.workflow_summary(db, project)
    latest_version = dataset_service.latest_version(db, project.id)
    feature_config = db.scalar(
        select(FeatureConfiguration)
        .where(FeatureConfiguration.project_id == project.id)
        .order_by(FeatureConfiguration.id.desc())
    )
    split = db.scalar(
        select(DatasetSplit)
        .where(DatasetSplit.project_id == project.id)
        .order_by(DatasetSplit.id.desc())
    )
    experiments = experiment_service.list_experiments(db, project.id)
    selected = experiment_service.selected_experiment(db, project.id)
    final_stage = workflow_service.get_stage(db, project.id, "final_validation")
    final_run = (
        db.get(WorkflowRun, final_stage.latest_run_id)
        if final_stage.latest_run_id
        else None
    )
    final_result = final_run.result_json if final_run and final_run.status == "completed" else None
    export_run: TrainingRun | None = None
    if final_result and final_result.get("training_run_id"):
        export_run = db.get(TrainingRun, int(final_result["training_run_id"]))
    if export_run is None and selected is not None:
        export_run = db.scalar(
            select(TrainingRun)
            .where(
                TrainingRun.project_id == project.id,
                TrainingRun.experiment_id == selected.id,
                TrainingRun.status == "completed",
            )
            .order_by(TrainingRun.id.desc())
        )
    exports = {
        "dataset": (
            {
                "id": latest_version.id,
                "filename": latest_version.original_filename,
                "rows": latest_version.row_count,
                "columns": latest_version.column_count,
                "download_url": (
                    f"/api/v1/projects/{project.id}/datasets/versions/"
                    f"{latest_version.id}/download"
                ),
            }
            if latest_version
            else None
        ),
        "training_run_id": export_run.id if export_run is not None else None,
        "model": artifact_descriptor(
            project.id,
            artifact_for_training_run(db, project.id, export_run.id, "model")
            if export_run is not None
            else None,
        ),
        "validation_predictions": artifact_descriptor(
            project.id,
            artifact_for_training_run(db, project.id, export_run.id, "validation_predictions")
            if export_run is not None
            else None,
        ),
        "test_predictions": artifact_descriptor(
            project.id,
            artifact_for_training_run(db, project.id, export_run.id, "test_predictions")
            if export_run is not None
            else None,
        ),
    }
    training_runs = list_training_runs(db, project.id)
    comparison = [
        {
            "experiment_id": item["experiment_id"],
            "name": item["experiment_name"],
            "algorithm_key": item["algorithm_key"],
            "primary_metric": item["primary_metric"],
            "metrics": item["metrics"],
        }
        for item in training_runs
        if item["status"] == "completed"
    ]
    return {
        "workflow": workflow,
        "dataset": (
            {
                "id": latest_version.id,
                "version_number": latest_version.version_number,
                "filename": latest_version.original_filename,
                "rows": latest_version.row_count,
                "columns": latest_version.column_count,
            }
            if latest_version
            else None
        ),
        "feature_config": (
            {
                "id": feature_config.id,
                "feature_count": len(feature_config.config_json.get("features", [])),
                "ignored_count": len(feature_config.config_json.get("ignored_columns", [])),
                "preprocessing": feature_config.config_json.get("preprocessing", {}),
            }
            if feature_config
            else None
        ),
        "split": split_service.split_summary(split) if split else None,
        "experiments": experiments,
        "selected_experiment": (
            {"id": selected.id, "name": selected.name, "algorithm_key": selected.algorithm_key}
            if selected
            else None
        ),
        "training_runs": training_runs,
        "comparison": comparison,
        "final_validation": final_result,
        "exports": exports,
        "reports": list_reports(db, project.id),
    }
