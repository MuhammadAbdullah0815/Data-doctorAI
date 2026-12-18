from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Experiment, FeatureConfiguration, Project, TrainingRun, User
from app.services import features as feature_service
from app.services import modeling
from app.services import splits as split_service
from app.services import workflow as workflow_service


def _normalize_hyperparameters(
    task_type: str, algorithm_key: str, raw: dict[str, Any]
) -> dict[str, Any]:
    definition = modeling.get_model_definition(task_type, algorithm_key)
    params = dict(definition["default_params"])
    for key, value in (raw or {}).items():
        clean_key = key[7:] if key.startswith("model__") else key
        params[clean_key] = value
    try:
        modeling.build_estimator(task_type, algorithm_key, params, 42)
    except TypeError as exc:
        raise AppError(
            "One or more hyperparameters are invalid for this model.",
            code="invalid_hyperparameters",
            details={"reason": str(exc)},
        ) from exc
    return params


def create_experiment(
    db: Session,
    project: Project,
    user: User,
    *,
    name: str,
    algorithm_key: str,
    hyperparameters: dict[str, Any],
    feature_config_id: int | None,
    split_id: int | None,
) -> Experiment:
    stage = workflow_service.validate_prerequisites(db, project.id, "model_selection")
    feature_config = (
        db.get(FeatureConfiguration, feature_config_id)
        if feature_config_id
        else feature_service.latest_feature_config(db, project.id)
    )
    if feature_config is None or feature_config.project_id != project.id:
        raise AppError(
            "Feature configuration not found.",
            code="feature_config_not_found",
            status_code=404,
        )
    split = (
        split_service.get_split(db, project.id, split_id)
        if split_id
        else split_service.latest_split(db, project.id)
    )
    if split.dataset_version_id != feature_config.dataset_version_id:
        raise AppError(
            "The split and feature configuration use different dataset versions.",
            code="dataset_version_mismatch",
            status_code=409,
        )
    if not project.task_type:
        raise AppError("Define the ML task type first.", code="task_type_required")
    definition = modeling.get_model_definition(project.task_type, algorithm_key)
    params = _normalize_hyperparameters(project.task_type, algorithm_key, hyperparameters)
    run = workflow_service.create_run(
        db,
        stage,
        config={
            "name": name,
            "algorithm_key": algorithm_key,
            "hyperparameters": params,
            "feature_config_id": feature_config.id,
            "split_id": split.id,
        },
        input_dataset_version_id=split.dataset_version_id,
        seed=split.seed,
    )
    db.query(Experiment).filter(
        Experiment.project_id == project.id, Experiment.is_selected.is_(True)
    ).update({"is_selected": False})
    experiment = Experiment(
        project_id=project.id,
        run_id=run.id,
        name=name,
        task_type=project.task_type,
        algorithm_key=algorithm_key,
        hyperparameters_json=params,
        feature_config_id=feature_config.id,
        split_id=split.id,
        status="configured",
    )
    db.add(experiment)
    db.commit()
    db.refresh(experiment)
    workflow_service.finish_run(
        db,
        run,
        status="completed",
        result={
            "experiment_id": experiment.id,
            "name": name,
            "algorithm_key": algorithm_key,
            "model_name": definition["name"],
            "feature_config_id": feature_config.id,
            "split_id": split.id,
        },
    )
    return experiment


def list_experiments(db: Session, project_id: int) -> list[dict[str, Any]]:
    experiments = list(
        db.scalars(
            select(Experiment)
            .where(Experiment.project_id == project_id)
            .order_by(Experiment.id.desc())
        )
    )
    items: list[dict[str, Any]] = []
    for experiment in experiments:
        training_run = db.scalar(
            select(TrainingRun)
            .where(
                TrainingRun.experiment_id == experiment.id,
                TrainingRun.status == "completed",
            )
            .order_by(TrainingRun.id.desc())
        )
        definition = next(
            (
                item
                for item in modeling.catalog_for(experiment.task_type)
                if item["key"] == experiment.algorithm_key
            ),
            {},
        )
        items.append(
            {
                "id": experiment.id,
                "name": experiment.name,
                "task_type": experiment.task_type,
                "algorithm_key": experiment.algorithm_key,
                "algorithm_name": definition.get("name", experiment.algorithm_key),
                "hyperparameters": experiment.hyperparameters_json,
                "status": experiment.status,
                "is_selected": experiment.is_selected,
                "split_id": experiment.split_id,
                "feature_config_id": experiment.feature_config_id,
                "created_at": experiment.created_at.isoformat(),
                "latest_training_run": (
                    {
                        "id": training_run.id,
                        "metrics": training_run.metrics_json.get("metrics", {}),
                        "primary_metric": training_run.metrics_json.get(
                            "primary_metric", {}
                        ),
                        "finished_at": training_run.finished_at.isoformat()
                        if training_run.finished_at
                        else None,
                    }
                    if training_run
                    else None
                ),
            }
        )
    return items


def get_experiment(db: Session, project_id: int, experiment_id: int) -> Experiment:
    experiment = db.get(Experiment, experiment_id)
    if experiment is None or experiment.project_id != project_id:
        raise AppError("Experiment not found.", code="experiment_not_found", status_code=404)
    return experiment


def select_experiment(
    db: Session, project_id: int, experiment_id: int
) -> Experiment:
    experiment = get_experiment(db, project_id, experiment_id)
    db.query(Experiment).filter(
        Experiment.project_id == project_id, Experiment.is_selected.is_(True)
    ).update({"is_selected": False})
    experiment.is_selected = True
    db.commit()
    db.refresh(experiment)
    return experiment


def selected_experiment(db: Session, project_id: int) -> Experiment | None:
    return db.scalar(
        select(Experiment).where(
            Experiment.project_id == project_id, Experiment.is_selected.is_(True)
        )
    )


def latest_training_run(
    db: Session, project_id: int, experiment_id: int | None = None
) -> TrainingRun:
    query = select(TrainingRun).where(
        TrainingRun.project_id == project_id, TrainingRun.status == "completed"
    )
    if experiment_id:
        query = query.where(TrainingRun.experiment_id == experiment_id)
    training_run = db.scalar(query.order_by(TrainingRun.id.desc()))
    if training_run is None:
        raise AppError(
            "Train an experiment before continuing.",
            code="training_run_required",
            status_code=409,
        )
    return training_run
