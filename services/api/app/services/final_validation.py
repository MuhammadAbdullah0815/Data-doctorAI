from __future__ import annotations

import json
from typing import Any

import joblib
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.time import utcnow
from app.models import (
    DatasetSplit,
    Experiment,
    FeatureConfiguration,
    ModelMetric,
    Project,
    Report,
    TrainingRun,
    User,
    WorkflowRun,
)
from app.services import experiments as experiment_service
from app.services import jobs as job_service
from app.services import modeling
from app.services import splits as split_service
from app.services import workflow as workflow_service
from app.services.storage import storage


def start_final_validation(
    db: Session,
    project: Project,
    user: User,
    *,
    experiment_id: int,
    confirm_test_reuse: bool,
) -> dict[str, Any]:
    stage = workflow_service.validate_prerequisites(db, project.id, "final_validation")
    experiment = experiment_service.get_experiment(db, project.id, experiment_id)
    if not experiment.is_selected:
        raise AppError(
            "Select this experiment before final validation.",
            code="experiment_not_selected",
            status_code=409,
        )
    training_run = experiment_service.latest_training_run(db, project.id, experiment.id)
    split = db.get(DatasetSplit, training_run.split_id)
    if split is None:
        raise AppError("Training split not found.", code="split_not_found")
    if split.test_used_at is not None and not confirm_test_reuse:
        raise AppError(
            "The locked test set has already been used. Confirm reuse to evaluate again.",
            code="test_set_locked",
            status_code=409,
            details={"used_at": split.test_used_at.isoformat()},
        )
    run = workflow_service.create_run(
        db,
        stage,
        config={
            "experiment_id": experiment.id,
            "training_run_id": training_run.id,
            "confirm_test_reuse": confirm_test_reuse,
        },
        input_dataset_version_id=split.dataset_version_id,
        seed=training_run.seed,
    )
    job = job_service.create_job(
        db,
        user_id=user.id,
        job_type="final_validation",
        project_id=project.id,
        stage_key="final_validation",
        workflow_run_id=run.id,
    )
    db.commit()
    job_service.enqueue_job(
        job.id,
        lambda session, job_record, progress: run_final_validation_job(
            session,
            job_record,
            progress,
            project.id,
            experiment.id,
            training_run.id,
            split.id,
            bool(confirm_test_reuse),
        ),
    )
    return {
        "job_id": job.id,
        "workflow_run_id": run.id,
        "experiment_id": experiment.id,
        "training_run_id": training_run.id,
        "status": "queued",
    }


def run_final_validation_job(
    db: Session,
    job: Any,
    progress: Any,
    project_id: int,
    experiment_id: int,
    training_run_id: int,
    split_id: int,
    confirm_test_reuse: bool,
) -> dict[str, Any]:
    project = db.get(Project, project_id)
    experiment = db.get(Experiment, experiment_id)
    training_run = db.get(TrainingRun, training_run_id)
    split = db.get(DatasetSplit, split_id)
    if project is None or experiment is None or training_run is None or split is None:
        raise AppError("Final validation context is missing.", code="context_missing")
    if not training_run.model_path:
        raise AppError("The trained model artifact is missing.", code="model_missing")
    try:
        progress(10, "Checking locked test set")
        if split.test_used_at is not None and not confirm_test_reuse:
            raise AppError(
                "The locked test set has already been used.",
                code="test_set_locked",
                status_code=409,
            )
        progress(25, "Loading model and locked test split")
        frame = split_service.load_split_frame(split)
        test_frame = frame[frame["_split"] == "test"]
        if test_frame.empty:
            raise AppError("The locked test split is empty.", code="split_invalid")
        feature_record = db.get(FeatureConfiguration, training_run.feature_config_id)
        if feature_record is None:
            raise AppError("Feature configuration is missing.", code="feature_config_required")
        config = feature_record.config_json
        X_test = modeling._prepare_features(test_frame, config)
        target = config.get("target_column")
        y_test = test_frame[target] if target else None
        pipeline = joblib.load(storage.absolute(training_run.model_path))
        progress(55, "Evaluating once on the locked test set")
        predictions = pipeline.predict(X_test)
        probabilities = (
            pipeline.predict_proba(X_test) if hasattr(pipeline, "predict_proba") else None
        )
        labels = list(pipeline.classes_) if hasattr(pipeline, "classes_") else None
        evaluation = modeling.evaluate_predictions(
            task_type=experiment.task_type,
            y_true=y_test,
            predictions=predictions,
            probabilities=probabilities,
            labels=labels,
            positive_label=project.positive_label,
            X=X_test,
            pipeline=pipeline,
        )
        prediction_frame = modeling._prediction_frame(
            X_test, y_test, predictions, probabilities, labels
        )
        validation_run_id = job.workflow_run_id
        split.test_used_at = utcnow()
        split.test_used_by_run_id = validation_run_id
        progress(75, "Saving test predictions and final report")
        prediction_artifact = modeling._save_artifact(
            db,
            project,
            training_run_id=training_run.id,
            kind="test_predictions",
            filename="test_predictions.csv",
            data=prediction_frame.to_csv(index=False).encode("utf-8"),
        )
        training_run.test_predictions_path = prediction_artifact.path
        metrics = evaluation["metrics"]
        for name, value in metrics.items():
            if isinstance(value, (int, float)):
                db.add(
                    ModelMetric(
                        training_run_id=training_run.id,
                        project_id=project.id,
                        run_id=training_run.run_id,
                        experiment_id=experiment.id,
                        split_kind="test",
                        metric_name=name,
                        metric_value=float(value),
                    )
                )
        report_payload = {
            "generated_at": utcnow().isoformat(),
            "project": {"id": project.id, "name": project.name, "goal": project.goal},
            "problem": {
                "task_type": project.task_type,
                "target_column": project.target_column,
                "positive_label": project.positive_label,
            },
            "experiment": {
                "id": experiment.id,
                "name": experiment.name,
                "algorithm_key": experiment.algorithm_key,
                "hyperparameters": experiment.hyperparameters_json,
            },
            "training_run_id": training_run.id,
            "test_lock": {
                "test_used_at": split.test_used_at.isoformat(),
                "reused": bool(confirm_test_reuse),
            },
            "split": {
                "id": split.id,
                "method": split.method,
                "ratios": split.ratios_json,
                "counts": {
                    "train": split.train_count,
                    "validation": split.val_count,
                    "test": split.test_count,
                },
            },
            "metrics": metrics,
            "primary_metric": evaluation["primary_metric"],
            "classes": evaluation["classes"],
            "confusion_matrix": evaluation["confusion_matrix"],
            "classification_report": evaluation["classification_report"],
            "feature_importance": evaluation["feature_importance"],
            "warnings": evaluation["warnings"],
        }
        serialized_report = json.dumps(
            modeling._jsonable(report_payload), indent=2, sort_keys=True
        )
        report_dir = storage.artifact_dir(project.user_id, project.id, "reports", validation_run_id)
        json_path, json_size, json_hash = storage.save_text(
            serialized_report, report_dir, "final_report.json"
        )
        csv_path, csv_size, csv_hash = storage.save_text(
            _metrics_csv(report_payload), report_dir, "final_report.csv"
        )
        json_report = Report(
            project_id=project.id,
            stage_key="final_validation",
            run_id=validation_run_id,
            kind="json",
            title=f"{project.name} final report",
            path=json_path,
        )
        csv_report = Report(
            project_id=project.id,
            stage_key="final_validation",
            run_id=validation_run_id,
            kind="csv",
            title=f"{project.name} final metrics",
            path=csv_path,
        )
        db.add_all([json_report, csv_report])
        db.commit()
        result = {
            "experiment_id": experiment.id,
            "training_run_id": training_run.id,
            "test_predictions_artifact_id": prediction_artifact.id,
            "report_ids": [json_report.id, csv_report.id],
            "report_artifacts": [
                {
                    "id": json_report.id,
                    "kind": "json",
                    "size": json_size,
                    "sha256": json_hash,
                    "filename": "final_report.json",
                },
                {
                    "id": csv_report.id,
                    "kind": "csv",
                    "size": csv_size,
                    "sha256": csv_hash,
                    "filename": "final_report.csv",
                },
            ],
            "metrics": metrics,
            "primary_metric": evaluation["primary_metric"],
            "figures": evaluation["figures"],
            "feature_importance": evaluation["feature_importance"],
            "classification_report": evaluation["classification_report"],
            "confusion_matrix": evaluation["confusion_matrix"],
            "test_rows": int(len(test_frame)),
            "test_reused": bool(confirm_test_reuse),
        }
        workflow_run = db.get(WorkflowRun, validation_run_id)
        if workflow_run is not None:
            workflow_service.finish_run(db, workflow_run, status="completed", result=result)
        return result
    except Exception:
        db.rollback()
        raise


def _metrics_csv(payload: dict[str, Any]) -> str:
    lines = ["section,metric,value"]
    for key, value in payload.get("metrics", {}).items():
        lines.append(f"test,{key},{value}")
    primary = payload.get("primary_metric") or {}
    lines.append(f"test,primary_{primary.get('name', 'score')},{primary.get('value')}")
    lines.append(f"dataset,test_rows,{payload['split']['counts']['test']}")
    lines.append(f"dataset,train_rows,{payload['split']['counts']['train']}")
    lines.append(f"dataset,validation_rows,{payload['split']['counts']['validation']}")
    return "\n".join(lines) + "\n"
