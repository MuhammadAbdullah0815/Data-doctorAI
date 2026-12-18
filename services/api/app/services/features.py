from __future__ import annotations

import copy
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import DatasetVersion, FeatureConfiguration, Project, User
from app.services import datasets as dataset_service
from app.services import workflow as workflow_service
from app.services.feature_engineering import (
    DEFAULT_FEATURE_SELECTION,
    DEFAULT_PREPROCESSING,
    expand_feature_specs,
    normalize_date_parts,
)


def _latest_version(db: Session, project_id: int) -> DatasetVersion:
    version = dataset_service.latest_version(db, project_id)
    if version is None:
        raise AppError("Upload a dataset first.", code="dataset_required", status_code=409)
    return version


def suggest_features(
    db: Session, project: Project, dataset_version_id: int | None = None
) -> dict[str, Any]:
    version = (
        dataset_service.get_version(db, project.id, dataset_version_id)
        if dataset_version_id
        else _latest_version(db, project.id)
    )
    profile = version.profile_json or {}
    target = project.target_column
    features: list[dict[str, Any]] = []
    ignored: list[dict[str, Any]] = []
    for column in profile.get("columns", []):
        name = column["name"]
        unique = int(column.get("stats", {}).get("unique", 0))
        if name == target:
            ignored.append({"name": name, "reason": "Target column"})
            continue
        semantic = column.get("semantic_type")
        if semantic in {"numeric", "boolean"}:
            kind = "numeric" if semantic == "numeric" else "categorical"
            features.append({"name": name, "kind": kind})
        elif semantic == "categorical":
            if unique > DEFAULT_PREPROCESSING["max_categories"]:
                ignored.append(
                    {
                        "name": name,
                        "reason": f"Too many categories ({unique}) for reliable one-hot encoding.",
                    }
                )
            else:
                features.append({"name": name, "kind": "categorical"})
        elif semantic == "datetime":
            features.append(
                {
                    "name": name,
                    "kind": "datetime",
                    "date_parts": ["year", "month", "day_of_week"],
                }
            )
        else:
            ignored.append(
                {
                    "name": name,
                    "reason": (
                        "High-cardinality or free-text column excluded from the baseline model."
                    ),
                }
            )
    if project.task_type in {"classification", "regression"} and not target:
        raise AppError(
            "Confirm a target column for supervised learning.",
            code="target_required",
            status_code=409,
        )
    return {
        "dataset_version_id": version.id,
        "target_column": target,
        "task_type": project.task_type,
        "features": features,
        "ignored_columns": ignored,
        "preprocessing": copy.deepcopy(DEFAULT_PREPROCESSING),
        "warnings": (
            ["No usable predictor columns were identified."] if not features else []
        ),
    }


def _normalize_config(
    suggestion: dict[str, Any], raw: dict[str, Any]
) -> dict[str, Any]:
    available = {item["name"]: item for item in suggestion["features"]}
    requested = raw.get("features")
    if requested is None:
        selected = list(available.values())
    else:
        selected = []
        for item in requested:
            name = item.get("name") if isinstance(item, dict) else str(item)
            if name not in available:
                raise AppError(
                    f"Column '{name}' is not available for feature preparation.",
                    code="invalid_feature",
                    details={"column": name},
                )
            feature = dict(available[name])
            if feature["kind"] == "datetime":
                raw_parts = item.get("date_parts") if isinstance(item, dict) else None
                feature["date_parts"] = normalize_date_parts(raw_parts)
            selected.append(feature)
    if not selected:
        raise AppError("Select at least one feature column.", code="features_required")
    names = {item["name"] for item in selected}
    if suggestion["target_column"] and suggestion["target_column"] in names:
        raise AppError("The target cannot be a feature.", code="target_protected")
    expand_feature_specs({"features": selected})

    raw_preprocessing = raw.get("preprocessing") or {}
    if not isinstance(raw_preprocessing, dict):
        raise AppError("Preprocessing must be an object.", code="invalid_preprocessing")
    preprocessing = copy.deepcopy(DEFAULT_PREPROCESSING)
    allowed_values = {
        "numeric_imputation": {"mean", "median", "constant"},
        "categorical_imputation": {"most_frequent", "constant"},
        "scaling": {"standard", "robust", "none"},
        "encoding": {"onehot", "ordinal"},
    }
    for key, allowed in allowed_values.items():
        if key in raw_preprocessing:
            preprocessing[key] = raw_preprocessing[key]
        if preprocessing[key] not in allowed:
            raise AppError(
                f"Invalid preprocessing option for {key}.",
                code="invalid_preprocessing",
                details={"allowed": sorted(allowed)},
            )
    try:
        preprocessing["max_categories"] = int(preprocessing["max_categories"])
    except (TypeError, ValueError) as exc:
        raise AppError("max_categories must be an integer.", code="invalid_preprocessing") from exc
    if not 2 <= preprocessing["max_categories"] <= 200:
        raise AppError(
            "max_categories must be between 2 and 200.", code="invalid_preprocessing"
        )

    raw_selection = raw_preprocessing.get("feature_selection") or {}
    if not isinstance(raw_selection, dict):
        raise AppError(
            "Feature selection settings must be an object.",
            code="invalid_feature_selection",
        )
    selection = dict(DEFAULT_FEATURE_SELECTION)
    for key in selection:
        if key in raw_selection:
            selection[key] = raw_selection[key]
    method = str(selection["method"])
    allowed_methods = {
        "none",
        "variance",
        "select_k_best",
        "mutual_info",
        "rfe",
        "model",
    }
    if method not in allowed_methods:
        raise AppError(
            f"Invalid feature selection method '{method}'.",
            code="invalid_feature_selection",
            details={"allowed": sorted(allowed_methods)},
        )
    if suggestion["task_type"] in {"clustering", "anomaly_detection"} and method not in {
        "none",
        "variance",
    }:
        raise AppError(
            "Supervised feature selection requires a classification or regression target.",
            code="invalid_feature_selection",
        )
    try:
        selection["k"] = int(selection["k"])
    except (TypeError, ValueError) as exc:
        raise AppError(
            "Feature selection k must be an integer.",
            code="invalid_feature_selection",
        ) from exc
    if not 1 <= selection["k"] <= 200:
        raise AppError(
            "Feature selection k must be between 1 and 200.",
            code="invalid_feature_selection",
        )
    try:
        selection["variance_threshold"] = float(selection["variance_threshold"])
    except (TypeError, ValueError) as exc:
        raise AppError(
            "Variance threshold must be numeric.",
            code="invalid_feature_selection",
        ) from exc
    if not 0 <= selection["variance_threshold"] <= 1:
        raise AppError(
            "Variance threshold must be between 0 and 1.",
            code="invalid_feature_selection",
        )
    estimator = str(selection["estimator"])
    if estimator not in {"linear", "tree"}:
        raise AppError(
            "Feature selection estimator must be 'linear' or 'tree'.",
            code="invalid_feature_selection",
        )
    selection["method"] = method
    selection["estimator"] = estimator
    preprocessing["feature_selection"] = selection

    selected_names = {item["name"] for item in selected}
    ignored = [
        item
        for item in suggestion["ignored_columns"]
        if item["name"] not in selected_names
    ]
    return {
        "dataset_version_id": suggestion["dataset_version_id"],
        "target_column": suggestion["target_column"],
        "task_type": suggestion["task_type"],
        "features": selected,
        "ignored_columns": ignored,
        "preprocessing": preprocessing,
    }


def create_feature_config(
    db: Session, project: Project, user: User, dataset_version_id: int, raw: dict[str, Any]
) -> FeatureConfiguration:
    stage = workflow_service.validate_prerequisites(db, project.id, "features")
    suggestion = suggest_features(db, project, dataset_version_id)
    config = _normalize_config(suggestion, raw)
    run = workflow_service.create_run(
        db,
        stage,
        config=config,
        input_dataset_version_id=dataset_version_id,
    )
    record = FeatureConfiguration(
        project_id=project.id,
        run_id=run.id,
        dataset_version_id=dataset_version_id,
        config_json=config,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    try:
        workflow_service.finish_run(
            db,
            run,
            status="completed",
            result={
                "feature_config_id": record.id,
                "feature_count": len(config["features"]),
                "ignored_count": len(config["ignored_columns"]),
            },
        )
    except Exception as exc:  # noqa: BLE001
        workflow_service.fail_run(db, run.id, f"{type(exc).__name__}: {exc}")
        raise
    return record


def latest_feature_config(db: Session, project_id: int) -> FeatureConfiguration:
    record = db.scalar(
        select(FeatureConfiguration)
        .where(FeatureConfiguration.project_id == project_id)
        .order_by(FeatureConfiguration.id.desc())
    )
    if record is None:
        raise AppError(
            "Complete feature preparation first.", code="feature_config_required", status_code=409
        )
    return record
