from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import DatasetSplit, Project, User
from app.services import datasets as dataset_service
from app.services import features as feature_service
from app.services import workflow as workflow_service
from app.services.storage import storage

SPLIT_KINDS = ("train", "validation", "test")


def _validate_ratios(raw: dict[str, float]) -> dict[str, float]:
    try:
        ratios = {key: float(raw.get(key, 0)) for key in SPLIT_KINDS}
    except (TypeError, ValueError) as exc:
        raise AppError("Split ratios must be numeric.", code="invalid_ratios") from exc
    if any(value <= 0 for value in ratios.values()):
        raise AppError(
            "Every split must receive a positive fraction.",
            code="invalid_ratios",
            details=ratios,
        )
    if abs(sum(ratios.values()) - 1.0) > 0.001:
        raise AppError(
            "Train, validation, and test ratios must add to 1.0.",
            code="invalid_ratios",
            details=ratios,
        )
    if min(ratios.values()) < 0.05:
        raise AppError("Each split must be at least 5% of the data.", code="invalid_ratios")
    return ratios


def _assert_minimums(counts: dict[str, int], total: int) -> None:
    if total < 15:
        raise AppError(
            "At least 15 rows are required to create train, validation, and test splits.",
            code="insufficient_rows",
        )
    empty = [key for key, value in counts.items() if value < 2]
    if empty:
        raise AppError(
            "Each split needs at least two rows.",
            code="insufficient_rows",
            details={"splits": empty, "counts": counts},
        )


def _distribution(frame: pd.DataFrame, target: str | None) -> dict[str, Any]:
    if not target or target not in frame.columns:
        return {}
    result: dict[str, Any] = {}
    for kind in SPLIT_KINDS:
        subset = frame[frame["_split"] == kind]
        counts = subset[target].value_counts(dropna=False).head(20)
        result[kind] = {
            str(index): int(count) for index, count in counts.items()
        }
    return result


def create_split(
    db: Session,
    project: Project,
    user: User,
    *,
    dataset_version_id: int,
    method: str,
    ratios: dict[str, float],
    seed: int,
    group_column: str | None,
    time_column: str | None,
    stratify: bool,
    target_column: str | None,
) -> tuple[DatasetSplit, dict[str, Any]]:
    stage = workflow_service.validate_prerequisites(db, project.id, "split")
    feature_config = feature_service.latest_feature_config(db, project.id)
    if feature_config.dataset_version_id != dataset_version_id:
        raise AppError(
            "Split the dataset version used by the active feature configuration.",
            code="dataset_version_mismatch",
            details={
                "expected": feature_config.dataset_version_id,
                "received": dataset_version_id,
            },
            status_code=409,
        )
    version = dataset_service.get_version(db, project.id, dataset_version_id)
    frame = dataset_service.load_version_frame(version)
    target = target_column or feature_config.config_json.get("target_column")
    if target and target != project.target_column:
        raise AppError("Split target does not match the project target.", code="target_mismatch")
    if project.task_type in {"classification", "regression"} and not target:
        raise AppError("A target column is required.", code="target_required")
    if target and target in frame.columns:
        before = len(frame)
        frame = frame[frame[target].notna()].reset_index(drop=True)
        dropped_missing_target = before - len(frame)
    else:
        dropped_missing_target = 0
    if len(frame) < 15:
        raise AppError(
            "Too few complete rows remain to create splits.", code="insufficient_rows"
        )
    ratios = _validate_ratios(ratios)
    if method not in {"random", "stratified", "group", "time"}:
        raise AppError("Unsupported split method.", code="invalid_split_method")
    if method == "group" and not group_column:
        raise AppError("Select a group column for grouped splitting.", code="group_required")
    if method == "time" and not time_column:
        raise AppError("Select a time column for time-based splitting.", code="time_required")
    if stratify and method == "random":
        method = "stratified"

    indices = np.arange(len(frame))
    train_idx: np.ndarray
    validation_idx: np.ndarray
    test_idx: np.ndarray
    warnings: list[str] = []
    if method == "time":
        if time_column not in frame.columns:
            raise AppError("Time column not found.", code="invalid_column")
        parsed = pd.to_datetime(frame[time_column], errors="coerce")
        if parsed.isna().mean() > 0.2:
            raise AppError(
                "Time column could not be parsed reliably.",
                code="invalid_time_column",
            )
        order = parsed.sort_values(kind="stable").index.to_numpy()
        n = len(order)
        train_end = max(2, int(n * ratios["train"]))
        validation_end = max(train_end + 2, int(n * (ratios["train"] + ratios["validation"])))
        validation_end = min(validation_end, n - 2)
        train_idx = order[:train_end]
        validation_idx = order[train_end:validation_end]
        test_idx = order[validation_end:]

    elif method == "group":
        if group_column not in frame.columns:
            raise AppError("Group column not found.", code="invalid_column")
        groups = frame[group_column].astype("string")
        first = GroupShuffleSplit(
            n_splits=1, test_size=ratios["validation"] + ratios["test"], random_state=seed
        )
        rest_positions, temp_positions = next(first.split(indices, groups=groups))
        temp_ratios = {
            "validation": ratios["validation"]
            / (ratios["validation"] + ratios["test"]),
            "test": ratios["test"] / (ratios["validation"] + ratios["test"]),
        }
        second = GroupShuffleSplit(
            n_splits=1, test_size=temp_ratios["test"], random_state=seed
        )
        temp_groups = groups.iloc[temp_positions]
        val_pos, test_pos = next(second.split(temp_positions, groups=temp_groups))
        train_idx = indices[rest_positions]
        validation_idx = indices[temp_positions[val_pos]]
        test_idx = indices[temp_positions[test_pos]]
        if set(groups.iloc[train_idx]) & set(groups.iloc[validation_idx]):
            raise AppError("Grouped split produced overlapping groups.", code="split_failed")
        if set(groups.iloc[train_idx]) & set(groups.iloc[test_idx]):
            raise AppError("Grouped split produced overlapping groups.", code="split_failed")
    else:
        stratify_values = None
        if method == "stratified":
            if project.task_type != "classification":
                raise AppError(
                    "Stratified splitting is only available for classification.",
                    code="invalid_split_method",
                )
            if not target or target not in frame.columns:
                raise AppError("A target column is required.", code="target_required")
            counts = frame[target].value_counts()
            if counts.empty or counts.min() < 3:
                warnings.append(
                    "Rare target classes prevented stratification; a random split was used."
                )
                stratify_values = None
            else:
                stratify_values = frame[target]
        try:
            train_idx, temp_idx = train_test_split(
                indices,
                test_size=ratios["validation"] + ratios["test"],
                random_state=seed,
                stratify=stratify_values,
            )
            temp_stratify = frame.loc[temp_idx, target] if stratify_values is not None else None
            validation_idx, test_idx = train_test_split(
                temp_idx,
                test_size=ratios["test"]
                / (ratios["validation"] + ratios["test"]),
                random_state=seed,
                stratify=temp_stratify,
            )
        except ValueError as exc:
            raise AppError(
                (
                    "The requested split could not be created. "
                    "Adjust the ratios or disable stratification."
                ),
                code="split_failed",
                details={"reason": str(exc)},
            ) from exc

    split_labels = pd.Series(index=frame.index, dtype="object")
    split_labels.loc[train_idx] = "train"
    split_labels.loc[validation_idx] = "validation"
    split_labels.loc[test_idx] = "test"
    if split_labels.isna().any():
        raise AppError("Split assignment left rows unassigned.", code="split_failed")
    frame["_split"] = split_labels
    counts = frame["_split"].value_counts().to_dict()
    count_map = {kind: int(counts.get(kind, 0)) for kind in SPLIT_KINDS}
    _assert_minimums(count_map, len(frame))

    run = workflow_service.create_run(
        db,
        stage,
        config={
            "dataset_version_id": dataset_version_id,
            "method": method,
            "ratios": ratios,
            "seed": seed,
            "group_column": group_column,
            "time_column": time_column,
            "target_column": target,
        },
        input_dataset_version_id=dataset_version_id,
        seed=seed,
    )
    try:
        relative_dir = storage.artifact_dir(
            user.id, project.id, "splits", f"run-{run.id}"
        )
        split_path = storage.save_dataframe_parquet(frame, relative_dir, "split.parquet")
        distribution = _distribution(frame, target)
        record = DatasetSplit(
            project_id=project.id,
            run_id=run.id,
            dataset_version_id=dataset_version_id,
            method=method,
            ratios_json=ratios,
            seed=seed,
            train_count=count_map["train"],
            val_count=count_map["validation"],
            test_count=count_map["test"],
            split_path=split_path,
            class_distribution_json={
                "target": target,
                "splits": distribution,
                "rows_removed_missing_target": dropped_missing_target,
            },
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        result = {
            "split_id": record.id,
            "counts": {
                "train": record.train_count,
                "validation": record.val_count,
                "test": record.test_count,
            },
            "warnings": warnings,
            "target": target,
            "distribution": distribution,
            "test_locked": record.test_used_at is None,
        }
        workflow_service.finish_run(db, run, status="completed", result=result)
    except Exception as exc:
        db.rollback()
        workflow_service.fail_run(db, run.id, f"{type(exc).__name__}: {exc}")
        raise
    return record, result


def latest_split(db: Session, project_id: int) -> DatasetSplit:
    record = db.scalar(
        select(DatasetSplit)
        .where(DatasetSplit.project_id == project_id)
        .order_by(DatasetSplit.id.desc())
    )
    if record is None:
        raise AppError("Create a dataset split first.", code="split_required", status_code=409)
    return record


def load_split_frame(split: DatasetSplit) -> pd.DataFrame:
    path = storage.absolute(split.split_path)
    if not path.exists():
        raise AppError("Split file is missing.", code="file_missing", status_code=500)
    return pd.read_parquet(path)


def split_summary(split: DatasetSplit) -> dict[str, Any]:
    return {
        "id": split.id,
        "dataset_version_id": split.dataset_version_id,
        "method": split.method,
        "ratios": split.ratios_json,
        "seed": split.seed,
        "counts": {
            "train": split.train_count,
            "validation": split.val_count,
            "test": split.test_count,
        },
        "class_distribution": split.class_distribution_json,
        "test_used_at": split.test_used_at.isoformat() if split.test_used_at else None,
        "created_at": split.created_at.isoformat(),
    }


def get_split(db: Session, project_id: int, split_id: int) -> DatasetSplit:
    split = db.get(DatasetSplit, split_id)
    if split is None or split.project_id != project_id:
        raise AppError("Dataset split not found.", code="split_not_found", status_code=404)
    return split
