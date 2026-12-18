from __future__ import annotations

import json
from typing import Any

import numpy as np
import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (
    ActivityLog,
    CleaningOperation,
    Dataset,
    DatasetVersion,
    Project,
    User,
    WorkflowRun,
)
from app.services import datasets as dataset_service
from app.services import workflow as workflow_service

SUPPORTED_OPERATIONS = {
    "fill_missing",
    "drop_missing_rows",
    "drop_duplicates",
    "drop_column",
    "clip_outliers",
    "cast_type",
    "replace_values",
    "strip_whitespace",
}


def _json_safe(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return None if not np.isfinite(value) else float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat()
    if isinstance(value, float) and not np.isfinite(value):
        return None
    return value


def _sample(frame: pd.DataFrame, limit: int = 8) -> list[dict[str, Any]]:
    return json.loads(frame.head(limit).to_json(orient="records", date_format="iso"))


def _require_column(frame: pd.DataFrame, column: str | None) -> str:
    if not column:
        raise AppError("This operation requires a column.", code="column_required")
    if column not in frame.columns:
        raise AppError(
            f"Column '{column}' does not exist.", code="invalid_column", details={"column": column}
        )
    return column


def _is_numeric(series: pd.Series) -> bool:
    return pd.api.types.is_numeric_dtype(series)


def _apply_one(
    frame: pd.DataFrame, operation: dict[str, Any], *, target_column: str | None
) -> tuple[pd.DataFrame, int, dict[str, Any]]:
    op_type = str(operation.get("type", "")).strip()
    if op_type not in SUPPORTED_OPERATIONS:
        raise AppError(
            f"Unsupported cleaning operation '{op_type}'.",
            code="unsupported_operation",
            details={"supported": sorted(SUPPORTED_OPERATIONS)},
        )
    params = operation.get("params") or {}
    column = operation.get("column")
    affected = 0
    metadata: dict[str, Any] = {}

    if op_type == "fill_missing":
        name = _require_column(frame, column)
        strategy = str(params.get("strategy", "median")).lower()
        missing_before = int(frame[name].isna().sum())
        if missing_before == 0:
            return frame, 0, {"missing_before": 0}
        if strategy == "mean":
            if not _is_numeric(frame[name]):
                raise AppError(
                    "Mean imputation requires a numeric column.", code="invalid_strategy"
                )
            fill_value = pd.to_numeric(frame[name], errors="coerce").mean()
        elif strategy == "median":
            if not _is_numeric(frame[name]):
                raise AppError(
                    "Median imputation requires a numeric column.", code="invalid_strategy"
                )
            fill_value = pd.to_numeric(frame[name], errors="coerce").median()
        elif strategy == "mode":
            modes = frame[name].dropna().mode()
            fill_value = modes.iloc[0] if not modes.empty else ""
        elif strategy == "constant":
            fill_value = params.get("value", "")
        elif strategy in {"ffill", "bfill"}:
            frame[name] = frame[name].ffill() if strategy == "ffill" else frame[name].bfill()
            affected = missing_before - int(frame[name].isna().sum())
            return frame, affected, {"strategy": strategy}
        else:
            raise AppError(
                "Unknown fill strategy.", code="invalid_strategy", details={"strategy": strategy}
            )
        if pd.isna(fill_value):
            raise AppError(
                "Cannot compute an imputation value from an empty column.", code="empty_column"
            )
        frame[name] = frame[name].fillna(fill_value)
        affected = missing_before - int(frame[name].isna().sum())
        metadata = {"strategy": strategy, "fill_value": _json_safe(fill_value)}
    elif op_type == "drop_missing_rows":
        subset = params.get("columns")
        if subset:
            subset = [_require_column(frame, item) for item in subset]
        before = len(frame)
        frame = frame.dropna(subset=subset or None, how=str(params.get("how", "any")))
        affected = before - len(frame)
        metadata = {"subset": subset or "all_columns"}
    elif op_type == "drop_duplicates":
        subset = params.get("subset")
        if subset:
            subset = [_require_column(frame, item) for item in subset]
        before = len(frame)
        frame = frame.drop_duplicates(subset=subset)
        affected = before - len(frame)
        metadata = {"subset": subset or "all_columns"}
    elif op_type == "drop_column":
        name = _require_column(frame, column)
        if name == target_column:
            raise AppError("The target column cannot be dropped.", code="target_protected")
        affected = len(frame)
        frame = frame.drop(columns=[name])
        metadata = {"dropped": name}
    elif op_type == "clip_outliers":
        name = _require_column(frame, column)
        if not _is_numeric(frame[name]):
            raise AppError("Outlier clipping requires a numeric column.", code="invalid_column")
        multiplier = float(params.get("multiplier", 1.5))
        if multiplier <= 0:
            raise AppError("Outlier multiplier must be positive.", code="invalid_parameter")
        numeric = pd.to_numeric(frame[name], errors="coerce")
        q1 = numeric.quantile(0.25)
        q3 = numeric.quantile(0.75)
        iqr = q3 - q1
        lower = q1 - multiplier * iqr
        upper = q3 + multiplier * iqr
        mask = (numeric < lower) | (numeric > upper)
        affected = int(mask.sum())
        frame[name] = numeric.clip(lower=lower, upper=upper)
        metadata = {
            "lower": _json_safe(lower),
            "upper": _json_safe(upper),
            "multiplier": multiplier,
        }
    elif op_type == "cast_type":
        name = _require_column(frame, column)
        dtype = str(params.get("dtype", "string")).lower()
        before_values = frame[name]
        if dtype == "numeric":
            converted = pd.to_numeric(frame[name], errors="coerce")
            affected = int((converted.isna() & before_values.notna()).sum())
            frame[name] = converted
        elif dtype == "datetime":
            converted = pd.to_datetime(frame[name], errors="coerce")
            affected = int((converted.isna() & before_values.notna()).sum())
            frame[name] = converted
        elif dtype in {"string", "category"}:
            frame[name] = frame[name].astype("string")
            if dtype == "category":
                frame[name] = frame[name].astype("category")
        else:
            raise AppError(
                "Unsupported cast type.", code="invalid_parameter", details={"dtype": dtype}
            )
        metadata = {"dtype": dtype}
    elif op_type == "replace_values":
        name = _require_column(frame, column)
        mapping = params.get("mapping")
        if not isinstance(mapping, dict) or not mapping:
            raise AppError("Replacement mapping is required.", code="invalid_parameter")
        before = frame[name].astype("string")
        for old in mapping:
            affected += int((before == str(old)).sum())
        frame[name] = frame[name].replace(mapping)
        metadata = {"replacements": len(mapping)}
    elif op_type == "strip_whitespace":
        names = [column] if column else list(frame.columns)
        for name in names:
            _require_column(frame, name)
            if frame[name].dtype == object or pd.api.types.is_string_dtype(frame[name]):
                original = frame[name].astype("string")
                stripped = original.str.strip()
                affected += int((original != stripped).fillna(False).sum())
                frame[name] = stripped
        metadata = {"columns": names}

    return frame, affected, metadata


def _apply_operations(
    frame: pd.DataFrame,
    operations: list[dict[str, Any]],
    *,
    target_column: str | None,
) -> tuple[pd.DataFrame, list[dict[str, Any]], list[dict[str, Any]]]:
    if not operations:
        raise AppError("Add at least one cleaning operation.", code="operations_required")
    working = frame.copy()
    report: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    for index, operation in enumerate(operations):
        before_rows, before_cols = working.shape
        working, affected, metadata = _apply_one(
            working, operation, target_column=target_column
        )
        if working.shape[1] == 0:
            raise AppError("Cleaning removed every column.", code="empty_dataset")
        if len(working) == 0:
            raise AppError("Cleaning removed every row.", code="empty_dataset")
        if target_column and target_column not in working.columns:
            raise AppError("The target column must remain in the dataset.", code="target_protected")
        report.append(
            {
                "sequence": index,
                "type": operation.get("type"),
                "column": operation.get("column"),
                "params": operation.get("params") or {},
                "rows_before": before_rows,
                "rows_after": len(working),
                "columns_before": before_cols,
                "columns_after": working.shape[1],
                "rows_affected": affected,
                **metadata,
            }
        )
        if affected == 0:
            warnings.append(
                {
                    "code": "operation_no_effect",
                    "severity": "info",
                    "message": (
                        f"Operation {index + 1} ({operation.get('type')}) affected no values."
                    ),
                }
            )
    if len(working) < 10:
        warnings.append(
            {
                "code": "very_few_rows",
                "severity": "high",
                "message": "Fewer than 10 rows remain after cleaning.",
            }
        )
    return working, report, warnings


def preview_cleaning(
    db: Session,
    project: Project,
    dataset_version_id: int,
    operations: list[dict[str, Any]],
) -> dict[str, Any]:
    version = dataset_service.get_version(db, project.id, dataset_version_id)
    frame = dataset_service.load_version_frame(version)
    processed, report, warnings = _apply_operations(
        frame, operations, target_column=project.target_column
    )
    missing_before = int(frame.isna().sum().sum())
    missing_after = int(processed.isna().sum().sum())
    return {
        "dataset_version_id": version.id,
        "shape_before": {"rows": int(len(frame)), "columns": int(frame.shape[1])},
        "shape_after": {"rows": int(len(processed)), "columns": int(processed.shape[1])},
        "missing_before": missing_before,
        "missing_after": missing_after,
        "operations": report,
        "warnings": warnings,
        "sample_before": _sample(frame),
        "sample_after": _sample(processed),
    }


def apply_cleaning(
    db: Session,
    project: Project,
    user: User,
    dataset_version_id: int,
    operations: list[dict[str, Any]],
    *,
    approved: bool,
) -> tuple[DatasetVersion, dict[str, Any], dict[str, Any]]:
    if not approved:
        raise AppError(
            "Review and approve the cleaning preview before applying it.",
            code="approval_required",
            status_code=409,
        )
    stage = workflow_service.validate_prerequisites(db, project.id, "cleaning")
    version = dataset_service.get_version(db, project.id, dataset_version_id)
    frame = dataset_service.load_version_frame(version)
    project = db.get(Project, project.id)

    run = workflow_service.create_run(
        db,
        stage,
        config={"dataset_version_id": dataset_version_id, "operations": operations},
        input_dataset_version_id=version.id,
    )
    try:
        processed, report, warnings = _apply_operations(
            frame, operations, target_column=project.target_column
        )
        dataset = db.get(Dataset, version.dataset_id)
        if dataset is None:
            raise AppError("Dataset not found.", code="dataset_not_found", status_code=404)
        filename = f"{version.original_filename.rsplit('.', 1)[0]}-cleaned.csv"
        derived, profile = dataset_service.create_derived_version(
            db,
            project=project,
            user=user,
            dataset=dataset,
            frame=processed,
            original_filename=filename,
            parent_version_id=version.id,
            run_id=run.id,
        )
        for item in report:
            db.add(
                CleaningOperation(
                    project_id=project.id,
                    run_id=run.id,
                    dataset_version_id=derived.id,
                    operation_type=item["type"],
                    column_name=item.get("column"),
                    params_json=item.get("params") or {},
                    rows_affected=item["rows_affected"],
                    sequence=item["sequence"],
                    approved=True,
                )
            )
        db.commit()
        result = {
            "input_dataset_version_id": version.id,
            "output_dataset_version_id": derived.id,
            "operations": report,
            "warnings": warnings,
            "shape_before": {"rows": int(len(frame)), "columns": int(frame.shape[1])},
            "shape_after": {"rows": int(len(processed)), "columns": int(processed.shape[1])},
            "missing_before": int(frame.isna().sum().sum()),
            "missing_after": int(processed.isna().sum().sum()),
        }
        workflow_service.finish_run(
            db,
            run,
            status="completed",
            result=result,
            output_dataset_version_id=derived.id,
        )
        return derived, profile, result
    except Exception as exc:
        db.rollback()
        workflow_service.fail_run(db, run.id, f"{type(exc).__name__}: {exc}")
        raise


def _version_summary(version: DatasetVersion | None) -> dict[str, Any] | None:
    if version is None:
        return None
    return {
        "id": version.id,
        "dataset_id": version.dataset_id,
        "version_number": version.version_number,
        "original_filename": version.original_filename,
        "row_count": version.row_count,
        "column_count": version.column_count,
        "parent_version_id": version.parent_version_id,
        "created_at": version.created_at.isoformat(),
    }


def cleaning_history(db: Session, project: Project) -> dict[str, Any]:
    stage = workflow_service.get_stage(db, project.id, "cleaning")
    runs = list(
        db.scalars(
            select(WorkflowRun)
            .where(
                WorkflowRun.project_id == project.id,
                WorkflowRun.stage_key == "cleaning",
                WorkflowRun.status == "completed",
            )
            .order_by(WorkflowRun.id.desc())
            .limit(50)
        )
    )
    run_ids = [run.id for run in runs]
    operations_by_run: dict[int, list[CleaningOperation]] = {}
    if run_ids:
        for operation in db.scalars(
            select(CleaningOperation)
            .where(CleaningOperation.run_id.in_(run_ids))
            .order_by(CleaningOperation.run_id, CleaningOperation.sequence)
        ):
            operations_by_run.setdefault(operation.run_id, []).append(operation)

    version_ids = {
        version_id
        for run in runs
        for version_id in (run.input_dataset_version_id, run.output_dataset_version_id)
        if version_id is not None
    }
    versions = {
        version.id: version
        for version in db.scalars(
            select(DatasetVersion).where(DatasetVersion.id.in_(version_ids))
        )
    }
    latest = dataset_service.latest_version(db, project.id)
    items: list[dict[str, Any]] = []
    for run in runs:
        config = run.config_json or {}
        if config.get("undo_run_id"):
            kind = "undo"
        elif config.get("restore_from_version_id"):
            kind = "restore"
        else:
            kind = "clean"
        operations = operations_by_run.get(run.id, [])
        input_version = versions.get(run.input_dataset_version_id or 0)
        output_version = versions.get(run.output_dataset_version_id or 0)
        items.append(
            {
                "run_id": run.id,
                "run_number": run.run_number,
                "kind": kind,
                "status": run.status,
                "created_at": run.created_at.isoformat(),
                "finished_at": run.finished_at.isoformat() if run.finished_at else None,
                "input_version": _version_summary(input_version),
                "output_version": _version_summary(output_version),
                "operations": [
                    {
                        "id": operation.id,
                        "type": operation.operation_type,
                        "column": operation.column_name,
                        "params": operation.params_json,
                        "rows_affected": operation.rows_affected,
                        "sequence": operation.sequence,
                    }
                    for operation in operations
                ],
                "rows_affected": sum(operation.rows_affected for operation in operations),
                "undoable": bool(
                    kind == "clean"
                    and stage.latest_run_id == run.id
                    and latest is not None
                    and run.output_dataset_version_id == latest.id
                    and input_version is not None
                ),
            }
        )
    return {"items": items}


def restore_version(
    db: Session,
    project: Project,
    user: User,
    source_version_id: int,
    *,
    undo_run_id: int | None = None,
) -> tuple[DatasetVersion, dict[str, Any], dict[str, Any]]:
    stage = workflow_service.validate_prerequisites(db, project.id, "cleaning")
    source = dataset_service.get_version(db, project.id, source_version_id)
    latest = dataset_service.latest_version(db, project.id)
    undo_run: WorkflowRun | None = None
    if undo_run_id is not None:
        undo_run = db.get(WorkflowRun, undo_run_id)
        if (
            undo_run is None
            or undo_run.project_id != project.id
            or undo_run.stage_key != "cleaning"
        ):
            raise AppError(
                "Cleaning run not found.", code="cleaning_run_not_found", status_code=404
            )
        if undo_run.status != "completed":
            raise AppError(
                "Only completed cleaning runs can be undone.",
                code="cleaning_run_not_completed",
                status_code=409,
            )
        if stage.latest_run_id != undo_run.id:
            raise AppError(
                "Only the latest cleaning run can be undone.",
                code="undo_not_latest",
                status_code=409,
            )
        if undo_run.input_dataset_version_id != source.id:
            raise AppError(
                "The undo target does not match the selected cleaning run.",
                code="invalid_undo_target",
                status_code=409,
            )
        if latest is None or undo_run.output_dataset_version_id != latest.id:
            raise AppError(
                "A newer dataset version exists. Restore a version explicitly instead.",
                code="undo_not_latest_version",
                status_code=409,
            )
    if latest is not None and latest.id == source.id:
        raise AppError(
            "This dataset version is already current.",
            code="version_already_current",
            status_code=409,
        )

    frame = dataset_service.load_version_frame(source)
    if project.target_column and project.target_column not in frame.columns:
        raise AppError(
            f"The current target column '{project.target_column}' is not present in this version.",
            code="target_missing",
            status_code=409,
        )
    dataset = db.get(Dataset, source.dataset_id)
    if dataset is None:
        raise AppError("Dataset not found.", code="dataset_not_found", status_code=404)

    config: dict[str, Any] = {"restore_from_version_id": source.id}
    suffix = "restored"
    if undo_run is not None:
        config["undo_run_id"] = undo_run.id
        suffix = "undo"
    run = workflow_service.create_run(
        db,
        stage,
        config=config,
        input_dataset_version_id=source.id,
    )
    try:
        stem = source.original_filename.rsplit(".", 1)[0]
        derived, profile = dataset_service.create_derived_version(
            db,
            project=project,
            user=user,
            dataset=dataset,
            frame=frame,
            original_filename=f"{stem}-{suffix}.csv",
            parent_version_id=source.id,
            run_id=run.id,
        )
        result = {
            "kind": "undo" if undo_run is not None else "restore",
            "restore_from_version_id": source.id,
            "undo_run_id": undo_run.id if undo_run is not None else None,
            "input_dataset_version_id": source.id,
            "output_dataset_version_id": derived.id,
            "shape": {"rows": int(len(frame)), "columns": int(frame.shape[1])},
        }
        workflow_service.finish_run(
            db,
            run,
            status="completed",
            result=result,
            output_dataset_version_id=derived.id,
        )
        db.add(
            ActivityLog(
                user_id=user.id,
                project_id=project.id,
                action=(
                    "stage.cleaning.undone"
                    if undo_run is not None
                    else "stage.cleaning.restored"
                ),
                detail_json={
                    "source_version_id": source.id,
                    "output_version_id": derived.id,
                    "undo_run_id": undo_run.id if undo_run is not None else None,
                },
            )
        )
        db.commit()
        return derived, profile, result
    except Exception as exc:
        db.rollback()
        workflow_service.fail_run(db, run.id, f"{type(exc).__name__}: {exc}")
        raise


def suggested_operations(db: Session, project: Project, dataset_version_id: int) -> dict[str, Any]:
    version = dataset_service.get_version(db, project.id, dataset_version_id)
    profile = version.profile_json or {}
    suggestions: list[dict[str, Any]] = []
    if profile.get("duplicate_rows"):
        suggestions.append(
            {
                "type": "drop_duplicates",
                "column": None,
                "params": {},
                "reason": f"{profile['duplicate_rows']} duplicate rows detected.",
                "impact": profile["duplicate_rows"],
            }
        )
    for column in profile.get("columns", []):
        name = column["name"]
        stats = column.get("stats", {})
        semantic = column.get("semantic_type")
        if stats.get("unique", 0) <= 1:
            if name != project.target_column:
                suggestions.append(
                    {
                        "type": "drop_column",
                        "column": name,
                        "params": {},
                        "reason": "Constant column has no predictive signal.",
                        "impact": stats.get("unique", 0),
                    }
                )
        elif stats.get("missing", 0):
            if semantic == "numeric":
                strategy = "median"
            else:
                strategy = "mode"
            suggestions.append(
                {
                    "type": "fill_missing",
                    "column": name,
                    "params": {"strategy": strategy},
                    "reason": f"{stats.get('missing_pct')}% missing values.",
                    "impact": stats.get("missing", 0),
                }
            )
        if semantic == "numeric" and stats.get("skew") is not None:
            if abs(float(stats["skew"])) >= 2 and name != project.target_column:
                suggestions.append(
                    {
                        "type": "clip_outliers",
                        "column": name,
                        "params": {"multiplier": 1.5},
                        "reason": f"Highly skewed distribution (skew={stats['skew']}).",
                        "impact": None,
                    }
                )
    if project.target_column:
        for column in profile.get("columns", []):
            name = column["name"]
            if (
                name != project.target_column
                and column.get("semantic_type") == "text"
                and column["stats"].get("unique", 0) >= max(
                    20, int(profile.get("shape", {}).get("rows", 1) * 0.9)
                )
            ):
                suggestions.append(
                    {
                        "type": "drop_column",
                        "column": name,
                        "params": {},
                        "reason": "Near-unique text column behaves like an identifier.",
                        "impact": column["stats"].get("unique"),
                    }
                )
    return {
        "dataset_version_id": version.id,
        "suggestions": suggestions[:20],
        "target_column": project.target_column,
    }
