from __future__ import annotations

import io
from typing import Any

import joblib
import numpy as np
from sklearn.metrics import make_scorer, silhouette_score
from sklearn.model_selection import GridSearchCV, RandomizedSearchCV
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.time import utcnow
from app.models import (
    DatasetSplit,
    Experiment,
    FeatureConfiguration,
    Project,
    TrainingRun,
    TuningRun,
    User,
    WorkflowRun,
)
from app.services import experiments as experiment_service
from app.services import jobs as job_service
from app.services import modeling
from app.services import splits as split_service
from app.services import workflow as workflow_service


def _silhouette_scorer() -> Any:
    def score(estimator: Any, X: Any, y: Any = None) -> float:
        labels = estimator.predict(X)
        unique = set(int(value) for value in np.unique(labels))
        if len(unique - {-1}) < 2 or len(labels) <= len(unique):
            return -1.0
        matrix = estimator.named_steps["preprocessor"].transform(X)
        try:
            return float(silhouette_score(matrix, labels))
        except Exception:  # noqa: BLE001
            return -1.0

    return make_scorer(score, greater_is_better=True)


def _search_space(definition: dict[str, Any], requested: dict[str, Any] | None) -> dict:
    if requested:
        return {
            (key if key.startswith("model__") else f"model__{key}"): value
            for key, value in requested.items()
            if isinstance(value, list) and value
        }
    return definition.get("param_grid") or {}


def _combination_count(space: dict[str, list]) -> int:
    if not space:
        return 0
    total = 1
    for values in space.values():
        total *= max(1, len(values))
    return total


def start_tuning(
    db: Session,
    project: Project,
    user: User,
    experiment_id: int,
    *,
    search_mode: str,
    n_iter: int,
    cv_folds: int,
    time_budget_seconds: int,
    param_grid: dict[str, list] | None,
) -> dict[str, Any]:
    stage = workflow_service.validate_prerequisites(db, project.id, "tuning")
    experiment = experiment_service.get_experiment(db, project.id, experiment_id)
    training_run = experiment_service.latest_training_run(db, project.id, experiment.id)
    split = db.get(DatasetSplit, training_run.split_id)
    if split is None:
        raise AppError("Training split not found.", code="split_not_found")
    if search_mode not in {"randomized", "grid"}:
        raise AppError("Search mode must be randomized or grid.", code="invalid_search_mode")
    run = workflow_service.create_run(
        db,
        stage,
        config={
            "experiment_id": experiment.id,
            "training_run_id": training_run.id,
            "search_mode": search_mode,
            "n_iter": n_iter,
            "cv_folds": cv_folds,
            "time_budget_seconds": time_budget_seconds,
            "param_grid": param_grid,
        },
        input_dataset_version_id=split.dataset_version_id,
        seed=training_run.seed,
    )
    job = job_service.create_job(
        db,
        user_id=user.id,
        job_type="hyperparameter_tuning",
        project_id=project.id,
        stage_key="tuning",
        workflow_run_id=run.id,
    )
    tuning_run = TuningRun(
        project_id=project.id,
        experiment_id=experiment.id,
        run_id=run.id,
        job_id=job.id,
        search_config_json={
            "search_mode": search_mode,
            "n_iter": n_iter,
            "cv_folds": cv_folds,
            "time_budget_seconds": time_budget_seconds,
            "param_grid": param_grid,
        },
        status="queued",
    )
    db.add(tuning_run)
    db.commit()
    db.refresh(tuning_run)
    job_service.enqueue_job(
        job.id,
        lambda session, job_record, progress: run_tuning_job(
            session, job_record, progress, tuning_run.id
        ),
    )
    return {
        "job_id": job.id,
        "tuning_run_id": tuning_run.id,
        "experiment_id": experiment.id,
        "status": tuning_run.status,
    }


def run_tuning_job(
    db: Session, job: Any, progress: Any, tuning_run_id: int
) -> dict[str, Any]:
    tuning_run = db.get(TuningRun, tuning_run_id)
    if tuning_run is None:
        raise AppError("Tuning run not found.", code="tuning_run_not_found")
    tuning_run.status = "running"
    tuning_run.created_at = tuning_run.created_at or utcnow()
    db.commit()
    experiment = db.get(Experiment, tuning_run.experiment_id)
    project = db.get(Project, tuning_run.project_id)
    if experiment is None or project is None:
        raise AppError("Tuning context is missing.", code="experiment_not_found")
    try:
        feature_config = db.get(FeatureConfiguration, experiment.feature_config_id)
        split = db.get(DatasetSplit, experiment.split_id)
        if feature_config is None or split is None:
            raise AppError("Experiment context is incomplete.", code="experiment_incomplete")
        frame = split_service.load_split_frame(split)
        train_frame = frame[frame["_split"] == "train"]
        validation_frame = frame[frame["_split"] == "validation"]
        config = feature_config.config_json
        X_train = modeling._prepare_features(train_frame, config)
        X_validation = modeling._prepare_features(validation_frame, config)
        target = config.get("target_column")
        y_train = train_frame[target] if target else None
        y_validation = validation_frame[target] if target else None
        progress(10, "Building tuning search space")
        definition = modeling.get_model_definition(
            experiment.task_type, experiment.algorithm_key
        )
        space = _search_space(definition, tuning_run.search_config_json.get("param_grid"))
        pipeline = modeling.build_pipeline(
            experiment.task_type,
            experiment.algorithm_key,
            experiment.hyperparameters_json,
            config,
            experiment.run_id,
        )
        search_config = tuning_run.search_config_json or {}
        cv_folds = int(search_config.get("cv_folds", 3))
        if y_train is not None:
            minimum_class = int(y_train.value_counts().min())
            cv_folds = max(2, min(cv_folds, minimum_class))
        best_params = dict(experiment.hyperparameters_json)
        best_score: float | None = None
        trials: list[dict[str, Any]] = []
        estimator: Any = pipeline
        scoring = definition.get("scoring")
        if space and scoring and experiment.task_type != "anomaly_detection":
            progress(20, f"Running {search_config.get('search_mode', 'randomized')} search")
            total = _combination_count(space)
            if search_config.get("search_mode") == "grid":
                search: Any = GridSearchCV(
                    pipeline,
                    space,
                    scoring=_silhouette_scorer()
                    if scoring == "silhouette"
                    else scoring,
                    cv=cv_folds,
                    n_jobs=-1,
                    refit=True,
                    error_score=np.nan,
                )
            else:
                search = RandomizedSearchCV(
                    pipeline,
                    space,
                    n_iter=max(1, min(int(search_config.get("n_iter", 10)), total)),
                    scoring=_silhouette_scorer()
                    if scoring == "silhouette"
                    else scoring,
                    cv=cv_folds,
                    n_jobs=-1,
                    refit=True,
                    random_state=experiment.run_id,
                    error_score=np.nan,
                )
            search.fit(X_train, y_train)
            estimator = search.best_estimator_
            best_params = {
                key.replace("model__", ""): value
                for key, value in (search.best_params_ or {}).items()
            }
            best_params = {**experiment.hyperparameters_json, **best_params}
            best_score = float(search.best_score_) if np.isfinite(search.best_score_) else None
            results = search.cv_results_
            indices = np.argsort(results["rank_test_score"])[:25]
            for index in indices:
                params = {
                    key.replace("model__", ""): results["params"][index][key]
                    for key in results["params"][index]
                }
                trials.append(
                    {
                        "rank": int(results["rank_test_score"][index]),
                        "mean_test_score": modeling._safe_metric(
                            results["mean_test_score"][index]
                        ),
                        "std_test_score": modeling._safe_metric(
                            results["std_test_score"][index]
                        ),
                        "params": modeling._jsonable(params),
                    }
                )
        else:
            progress(25, "Fitting tuned model with default search space")
            estimator.fit(X_train, y_train)
        progress(70, "Evaluating tuned model on validation data")
        predictions = estimator.predict(X_validation)
        probabilities = (
            estimator.predict_proba(X_validation)
            if hasattr(estimator, "predict_proba")
            else None
        )
        labels = list(estimator.classes_) if hasattr(estimator, "classes_") else None
        evaluation = modeling.evaluate_predictions(
            task_type=experiment.task_type,
            y_true=y_validation,
            predictions=predictions,
            probabilities=probabilities,
            labels=labels,
            positive_label=project.positive_label,
            X=X_validation,
            pipeline=estimator,
        )
        prediction_frame = modeling._prediction_frame(
            X_validation, y_validation, predictions, probabilities, labels
        )
        buffer = io.BytesIO()
        joblib.dump(estimator, buffer)
        tuned_training_run = TrainingRun(
            experiment_id=experiment.id,
            project_id=project.id,
            run_id=tuning_run.run_id,
            job_id=job.id,
            split_id=experiment.split_id,
            feature_config_id=experiment.feature_config_id,
            seed=experiment.run_id,
            status="completed",
            started_at=utcnow(),
            metrics_json={},
        )
        db.add(tuned_training_run)
        db.commit()
        db.refresh(tuned_training_run)
        tuned_output = {
            "evaluation": evaluation,
            "prediction_frame": prediction_frame,
            "model_bytes": buffer.getvalue(),
            "classes": labels or [],
            "rows": {"train": len(train_frame), "validation": len(validation_frame)},
            "metrics": evaluation["metrics"],
        }
        serialized = modeling.serialize_training_output(
            db, project, tuned_training_run, tuned_output
        )
        tuning_run.status = "completed"
        tuning_run.best_params_json = modeling._jsonable(best_params)
        tuning_run.best_score = best_score
        tuning_run.trials_json = trials
        tuning_run.finished_at = utcnow()
        experiment.hyperparameters_json = best_params
        experiment.status = "tuned"
        db.commit()
        progress(92, "Recording tuned model")
        workflow_run = db.get(WorkflowRun, tuning_run.run_id)
        result = {
            "tuning_run_id": tuning_run.id,
            "tuned_training_run_id": tuned_training_run.id,
            "experiment_id": experiment.id,
            "best_params": modeling._jsonable(best_params),
            "best_score": best_score,
            "trials": trials,
            "training": serialized,
        }
        if workflow_run is not None:
            workflow_service.finish_run(
                db, workflow_run, status="completed", result=result
            )
        return result
    except Exception as exc:
        db.rollback()
        tuning_run = db.get(TuningRun, tuning_run_id)
        if tuning_run is not None:
            tuning_run.status = "failed"
            tuning_run.error = f"{type(exc).__name__}: {exc}"
            tuning_run.finished_at = utcnow()
            db.commit()
        raise
