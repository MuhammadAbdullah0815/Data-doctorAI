from __future__ import annotations

import csv
import io
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from fastapi import UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.time import utcnow
from app.models import (
    ActivityLog,
    Dataset,
    DatasetColumn,
    DatasetVersion,
    Project,
    Report,
    UsageRecord,
    User,
    WorkflowRun,
)
from app.services import workflow as workflow_service
from app.services.storage import storage

ALLOWED_EXTENSIONS = {".csv", ".xlsx"}
ENCODINGS = ["utf-8-sig", "utf-8", "cp1252", "latin-1"]


def _clean_number(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        number = float(value)
        if math.isnan(number) or math.isinf(number):
            return None
        return round(number, 6)
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    return value


def _sanitize_json(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(key): _sanitize_json(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_sanitize_json(item) for item in value]
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        number = float(value)
        return None if math.isnan(number) or math.isinf(number) else round(number, 6)
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    if value is None or isinstance(value, (str, int)):
        return value
    return str(value)


def infer_semantic_type(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    sample = series.dropna().astype(str).head(200)
    if sample.empty:
        return "unknown"
    name_hint = str(series.name).lower()
    date_hint = any(word in name_hint for word in ("date", "time", "day", "month", "year"))
    if date_hint:
        parsed = pd.to_datetime(sample, errors="coerce")
        if parsed.notna().mean() >= 0.8:
            return "datetime"
    if series.nunique(dropna=True) <= max(20, int(len(series) * 0.05)):
        return "categorical"
    return "text"


def column_stats(series: pd.Series, semantic_type: str) -> dict[str, Any]:
    missing = int(series.isna().sum())
    unique = int(series.nunique(dropna=True))
    stats: dict[str, Any] = {
        "missing": missing,
        "missing_pct": round((missing / max(len(series), 1)) * 100, 2),
        "unique": unique,
        "top_values": [],
        "samples": [],
    }
    try:
        stats["samples"] = [_sanitize_json(item) for item in series.dropna().head(5).tolist()]
    except Exception:  # noqa: BLE001
        stats["samples"] = []
    if semantic_type == "numeric":
        numeric = pd.to_numeric(series, errors="coerce")
        for name, value in {
            "mean": numeric.mean(),
            "median": numeric.median(),
            "std": numeric.std(),
            "min": numeric.min(),
            "max": numeric.max(),
            "q1": numeric.quantile(0.25),
            "q3": numeric.quantile(0.75),
            "skew": numeric.skew(),
        }.items():
            stats[name] = _clean_number(value)
    elif semantic_type in {"categorical", "boolean", "text", "unknown"}:
        counts = series.dropna().astype(str).value_counts().head(10)
        stats["top_values"] = [
            {"value": str(index), "count": int(count)} for index, count in counts.items()
        ]
    elif semantic_type == "datetime":
        parsed = pd.to_datetime(series, errors="coerce")
        stats["min"] = parsed.min().isoformat() if parsed.notna().any() else None
        stats["max"] = parsed.max().isoformat() if parsed.notna().any() else None
    return stats


def build_profile(
    frame: pd.DataFrame,
    *,
    target_column: str | None = None,
    sample_limit: int = 200_000,
) -> dict[str, Any]:
    sampled = frame if len(frame) <= sample_limit else frame.head(sample_limit).copy()
    duplicate_rows = int(sampled.duplicated().sum())
    columns: list[dict[str, Any]] = []
    for name in sampled.columns:
        series = sampled[name]
        semantic = infer_semantic_type(series)
        columns.append(
            {
                "name": str(name),
                "dtype": str(series.dtype),
                "semantic_type": semantic,
                "nullable": bool(series.isna().any()),
                "stats": column_stats(series, semantic),
            }
        )

    warnings: list[dict[str, Any]] = []
    total_missing = sum(column["stats"]["missing"] for column in columns)
    if total_missing:
        warnings.append(
            {
                "code": "missing_values",
                "severity": "warning",
                "message": f"{total_missing:,} missing cells detected.",
            }
        )
    if duplicate_rows:
        warnings.append(
            {
                "code": "duplicate_rows",
                "severity": "warning",
                "message": f"{duplicate_rows:,} duplicate rows detected.",
            }
        )
    for column in columns:
        if column["stats"]["unique"] <= 1:
            warnings.append(
                {
                    "code": "constant_column",
                    "severity": "warning",
                    "message": f"Column '{column['name']}' has a single unique value.",
                    "column": column["name"],
                }
            )
        if column["stats"]["missing_pct"] >= 40:
            warnings.append(
                {
                    "code": "high_missing",
                    "severity": "warning",
                    "message": (
                        f"Column '{column['name']}' is "
                        f"{column['stats']['missing_pct']}% missing."
                    ),
                    "column": column["name"],
                }
            )
        if column["semantic_type"] == "text" and column["stats"]["unique"] > len(sampled) * 0.9:
            warnings.append(
                {
                    "code": "high_cardinality",
                    "severity": "info",
                    "message": (
                        f"Column '{column['name']}' has very high cardinality "
                        "and may behave like an identifier."
                    ),
                    "column": column["name"],
                }
            )

    numeric_columns = [column["name"] for column in columns if column["semantic_type"] == "numeric"]
    correlations: dict[str, Any] = {}
    if 1 < len(numeric_columns) <= 30:
        correlation = sampled[numeric_columns].apply(pd.to_numeric, errors="coerce").corr()
        correlations = _sanitize_json(correlation.round(4).to_dict())
        if target_column and target_column in numeric_columns:
            target_corr = correlation[target_column].drop(target_column, errors="ignore")
            for name, value in target_corr.items():
                if value is not None and abs(float(value)) >= 0.98:
                    warnings.append(
                        {
                            "code": "target_leakage_risk",
                            "severity": "high",
                            "message": (
                                f"Column '{name}' is almost perfectly correlated with the target."
                            ),
                            "column": str(name),
                        }
                    )

    class_distribution: dict[str, Any] = {}
    if target_column and target_column in sampled.columns:
        target = sampled[target_column]
        if target.nunique(dropna=True) <= 50:
            counts = target.astype(str).value_counts()
            class_distribution = {
                "target": target_column,
                "counts": {str(k): int(v) for k, v in counts.items()},
            }
            if len(counts) > 1:
                imbalance = float(counts.iloc[0] / max(counts.sum(), 1))
                if imbalance > 0.8:
                    warnings.append(
                        {
                            "code": "class_imbalance",
                            "severity": "warning",
                            "message": (
                                f"Target '{target_column}' is imbalanced "
                                f"({counts.index[0]} = {imbalance:.1%})."
                            ),
                        }
                    )

    suggestions = suggest_targets(columns, len(sampled))
    return {
        "shape": {"rows": int(len(frame)), "columns": int(frame.shape[1])},
        "sampled_rows": int(len(sampled)),
        "duplicate_rows": duplicate_rows,
        "missing_cells": total_missing,
        "memory_bytes": int(sampled.memory_usage(deep=True).sum()),
        "columns": columns,
        "correlations": correlations,
        "class_distribution": class_distribution,
        "warnings": warnings,
        "target_suggestions": suggestions,
        "generated_at": utcnow().isoformat() + "Z",
    }


def suggest_targets(columns: list[dict[str, Any]], row_count: int) -> list[dict[str, Any]]:
    suggestions: list[dict[str, Any]] = []
    for column in columns:
        stats = column["stats"]
        name = column["name"]
        semantic = column["semantic_type"]
        unique = stats["unique"]
        lower = name.lower()
        if semantic in {"categorical", "boolean"} and 1 < unique <= 20:
            reason = "Low-cardinality column suitable for classification or clustering."
            if any(word in lower for word in ("target", "label", "class", "churn", "outcome")):
                reason = "The column name suggests a likely prediction target."
            suggestions.append(
                {
                    "column": name,
                    "task_types": ["classification", "clustering"],
                    "reason": reason,
                    "unique": unique,
                }
            )
        elif semantic == "numeric" and unique > max(20, int(row_count * 0.2)):
            suggestions.append(
                {
                    "column": name,
                    "task_types": ["regression", "anomaly_detection"],
                    "reason": "Continuous numeric column with many distinct values.",
                    "unique": unique,
                }
            )
    return suggestions[:8]


def _assert_unique_raw_headers(names: list[Any]) -> None:
    cleaned = [str(name).strip() for name in names]
    seen: set[str] = set()
    duplicates: set[str] = set()
    for name in cleaned:
        if name in seen:
            duplicates.add(name)
        seen.add(name)
    if duplicates:
        raise AppError(
            "Column headers must be unique.",
            code="duplicate_headers",
            details={"duplicates": sorted(duplicates)},
        )


def _read_uploaded_frame(
    path: Path, extension: str, max_rows: int
) -> tuple[pd.DataFrame, str | None]:
    if extension == ".xlsx":
        with path.open("rb") as handle:
            magic = handle.read(4)
        if magic[:2] != b"PK":
            raise AppError("The file is not a valid XLSX workbook.", code="invalid_xlsx")
        try:
            header_probe = pd.read_excel(path, header=None, nrows=1)
            _assert_unique_raw_headers(list(header_probe.iloc[0].tolist()))
            frame = pd.read_excel(path, nrows=max_rows + 1)
        except AppError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise AppError(
                f"Could not parse the Excel workbook: {exc}", code="parse_error"
            ) from exc
        return frame, None

    raw = path.read_bytes()
    if b"\x00" in raw[:8192]:
        raise AppError("CSV uploads must be text, not binary data.", code="invalid_csv")
    last_error: Exception | None = None
    for encoding in ENCODINGS:
        try:
            with path.open("r", encoding=encoding, newline="") as handle:
                reader = csv.reader(handle)
                try:
                    header = next(reader)
                except StopIteration as exc:
                    raise AppError("The dataset has no columns.", code="no_columns") from exc
            _assert_unique_raw_headers(header)
            frame = pd.read_csv(path, encoding=encoding, nrows=max_rows + 1, low_memory=False)
            return frame, encoding
        except UnicodeDecodeError as exc:
            last_error = exc
            continue
        except AppError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise AppError(f"Could not parse the CSV file: {exc}", code="parse_error") from exc
    raise AppError(f"Could not decode the CSV file: {last_error}", code="encoding_error")


def _normalize_columns(frame: pd.DataFrame) -> pd.DataFrame:
    if frame.shape[1] == 0:
        raise AppError("The dataset has no columns.", code="no_columns")
    names: list[str] = []
    for index, name in enumerate(frame.columns):
        clean = str(name).strip()
        if not clean or clean.lower().startswith("unnamed:"):
            raise AppError(
                "Every column must have a non-empty header.",
                code="invalid_headers",
                details={"column_index": index},
            )
        names.append(clean)
    if len(set(names)) != len(names):
        raise AppError("Column headers must be unique.", code="duplicate_headers")
    frame = frame.copy()
    frame.columns = names
    frame = frame.replace([np.inf, -np.inf], np.nan)
    return frame


def get_version(db: Session, project_id: int, version_id: int) -> DatasetVersion:
    version = db.get(DatasetVersion, version_id)
    if version is None or version.project_id != project_id:
        raise AppError(
            "Dataset version not found.", code="dataset_version_not_found", status_code=404
        )
    return version


def latest_version(db: Session, project_id: int) -> DatasetVersion | None:
    return db.scalar(
        select(DatasetVersion)
        .where(DatasetVersion.project_id == project_id)
        .order_by(DatasetVersion.id.desc())
        .limit(1)
    )


def load_version_frame(version: DatasetVersion) -> pd.DataFrame:
    if version.parquet_path:
        return storage.read_dataframe(version.parquet_path)
    return storage.read_dataframe(version.storage_path)


def create_derived_version(
    db: Session,
    *,
    project: Project,
    user: User,
    dataset: Dataset,
    frame: pd.DataFrame,
    original_filename: str,
    parent_version_id: int,
    run_id: int | None = None,
) -> tuple[DatasetVersion, dict[str, Any]]:
    if frame.shape[1] == 0 or len(frame) == 0:
        raise AppError("Derived dataset is empty.", code="empty_dataset")
    next_version = (
        db.scalar(
            select(func.max(DatasetVersion.version_number)).where(
                DatasetVersion.dataset_id == dataset.id
            )
        )
        or 0
    ) + 1
    relative_dir = storage.dataset_dir(user.id, project.id, dataset.id)
    csv_text = frame.to_csv(index=False)
    storage_path, size, sha256 = storage.save_text(
        csv_text, relative_dir, f"v{next_version}-derived.csv"
    )
    parquet_path: str | None = None
    try:
        parquet_path = storage.save_dataframe_parquet(
            frame, relative_dir, f"v{next_version}-derived.parquet"
        )
    except Exception:  # noqa: BLE001
        parquet_path = None
    profile = build_profile(frame, target_column=project.target_column)
    version = DatasetVersion(
        dataset_id=dataset.id,
        project_id=project.id,
        version_number=next_version,
        original_filename=Path(original_filename).name,
        storage_path=storage_path,
        parquet_path=parquet_path,
        file_size=size,
        sha256=sha256,
        row_count=int(len(frame)),
        column_count=int(frame.shape[1]),
        encoding="utf-8",
        status="ready",
        profile_json=profile,
        parent_version_id=parent_version_id,
        created_by_run_id=run_id,
    )
    db.add(version)
    db.commit()
    db.refresh(version)
    for ordinal, column in enumerate(profile["columns"]):
        db.add(
            DatasetColumn(
                dataset_version_id=version.id,
                name=column["name"],
                ordinal=ordinal,
                dtype=column["dtype"],
                semantic_type=column["semantic_type"],
                nullable=column["nullable"],
                missing_count=int(column["stats"]["missing"]),
                unique_count=int(column["stats"]["unique"]),
                stats_json=column["stats"],
            )
        )
    db.commit()
    return version, profile


def upload_dataset(
    db: Session,
    project: Project,
    user: User,
    upload: UploadFile,
    *,
    dataset_id: int | None = None,
    name: str | None = None,
) -> tuple[Dataset, DatasetVersion, dict[str, Any]]:
    settings = get_settings()
    original_name = Path(upload.filename or "dataset.csv").name
    extension = Path(original_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise AppError(
            "Only CSV and XLSX files are supported.",
            code="unsupported_file_type",
            status_code=415,
        )

    dataset: Dataset | None = None
    if dataset_id is not None:
        dataset = db.get(Dataset, dataset_id)
        if dataset is None or dataset.project_id != project.id:
            raise AppError("Dataset not found.", code="dataset_not_found", status_code=404)
    if dataset is None:
        dataset = Dataset(
            project_id=project.id,
            name=(name or Path(original_name).stem).strip()[:200] or "Dataset",
        )
        db.add(dataset)
        db.commit()
        db.refresh(dataset)

    next_version = (
        db.scalar(
            select(func.max(DatasetVersion.version_number)).where(
                DatasetVersion.dataset_id == dataset.id
            )
        )
        or 0
    ) + 1
    relative_dir = storage.dataset_dir(user.id, project.id, dataset.id)

    storage_path, size, sha256 = storage.save_upload(
        upload,
        relative_dir,
        max_bytes=settings.max_upload_bytes,
        filename=original_name,
    )
    try:
        frame, encoding = _read_uploaded_frame(
            storage.absolute(storage_path), extension, settings.max_rows
        )
        if len(frame) > settings.max_rows:
            raise AppError(
                f"Dataset exceeds the {settings.max_rows:,} row limit.",
                code="too_many_rows",
                status_code=413,
            )
        if len(frame) == 0:
            raise AppError("The dataset has no rows.", code="no_rows")
        if frame.shape[1] > settings.max_columns:
            raise AppError(
                f"Dataset exceeds the {settings.max_columns} column limit.",
                code="too_many_columns",
                status_code=413,
            )
        frame = _normalize_columns(frame)
        profile = build_profile(frame, target_column=project.target_column)
    except Exception:
        storage.delete_file(storage_path)
        raise

    parquet_path = None
    try:
        parquet_rel = storage.save_dataframe_parquet(
            frame, relative_dir, f"v{next_version}-raw.parquet"
        )
        parquet_path = parquet_rel
    except Exception:  # noqa: BLE001
        parquet_path = None

    version = DatasetVersion(
        dataset_id=dataset.id,
        project_id=project.id,
        version_number=next_version,
        original_filename=original_name,
        storage_path=storage_path,
        parquet_path=parquet_path,
        file_size=size,
        sha256=sha256,
        row_count=int(len(frame)),
        column_count=int(frame.shape[1]),
        encoding=encoding,
        status="ready",
        profile_json=profile,
    )
    db.add(version)
    db.commit()
    db.refresh(version)

    for ordinal, column in enumerate(profile["columns"]):
        db.add(
            DatasetColumn(
                dataset_version_id=version.id,
                name=column["name"],
                ordinal=ordinal,
                dtype=column["dtype"],
                semantic_type=column["semantic_type"],
                nullable=column["nullable"],
                missing_count=int(column["stats"]["missing"]),
                unique_count=int(column["stats"]["unique"]),
                stats_json=column["stats"],
            )
        )
    db.commit()

    stage = workflow_service.get_stage(db, project.id, "upload")
    workflow_service.mark_stage_complete(
        db,
        stage,
        config={
            "dataset_id": dataset.id,
            "version_id": version.id,
            "filename": original_name,
            "sha256": sha256,
        },
        result={
            "version_id": version.id,
            "rows": version.row_count,
            "columns": version.column_count,
        },
        output_dataset_version_id=version.id,
    )
    db.add(
        ActivityLog(
            user_id=user.id,
            project_id=project.id,
            action="dataset.uploaded",
            detail_json={
                "dataset_id": dataset.id,
                "version_id": version.id,
                "filename": original_name,
                "rows": version.row_count,
            },
        )
    )
    db.add(
        UsageRecord(
            user_id=user.id,
            project_id=project.id,
            kind="upload_mb",
            quantity=round(size / (1024 * 1024), 3),
            detail_json={"version_id": version.id},
        )
    )
    db.commit()
    return dataset, version, profile


def preview_version(
    db: Session,
    project_id: int,
    version_id: int,
    *,
    page: int = 1,
    page_size: int = 50,
    sort_by: str | None = None,
    sort_dir: str = "asc",
    search: str | None = None,
) -> dict[str, Any]:
    version = get_version(db, project_id, version_id)
    frame = load_version_frame(version)
    filtered = frame
    if search:
        scan = frame.head(100_000).astype(str)
        mask = scan.apply(
            lambda column: column.str.contains(search, case=False, na=False, regex=False)
        ).any(axis=1)
        filtered = frame.loc[mask]
    if sort_by:
        if sort_by not in filtered.columns:
            raise AppError("Sort column not found.", code="invalid_sort_column")
        filtered = filtered.sort_values(
            by=sort_by, ascending=sort_dir.lower() != "desc", kind="mergesort"
        )
    total = int(len(filtered))
    page_size = max(1, min(page_size, 200))
    start = (max(page, 1) - 1) * page_size
    page_frame = filtered.iloc[start : start + page_size]
    rows = json.loads(page_frame.to_json(orient="records", date_format="iso"))
    columns = [
        {
            "name": column.name,
            "semantic_type": column.semantic_type,
            "dtype": column.dtype,
        }
        for column in sorted(
            db.scalars(
                select(DatasetColumn)
                .where(DatasetColumn.dataset_version_id == version.id)
                .order_by(DatasetColumn.ordinal)
            ),
            key=lambda item: item.ordinal,
        )
    ]
    return {
        "version_id": version.id,
        "page": page,
        "page_size": page_size,
        "total": total,
        "columns": columns,
        "rows": rows,
        "search_limited": bool(search and len(frame) > 100_000),
    }


def version_profile(db: Session, project_id: int, version_id: int) -> dict[str, Any]:
    version = get_version(db, project_id, version_id)
    columns = list(
        db.scalars(
            select(DatasetColumn)
            .where(DatasetColumn.dataset_version_id == version.id)
            .order_by(DatasetColumn.ordinal)
        )
    )
    return {
        "version": {
            "id": version.id,
            "dataset_id": version.dataset_id,
            "version_number": version.version_number,
            "original_filename": version.original_filename,
            "rows": version.row_count,
            "columns": version.column_count,
            "file_size": version.file_size,
            "sha256": version.sha256,
            "parent_version_id": version.parent_version_id,
            "created_by_run_id": version.created_by_run_id,
            "created_at": version.created_at.isoformat(),
        },
        "profile": version.profile_json,
        "column_details": [
            {
                "name": column.name,
                "ordinal": column.ordinal,
                "dtype": column.dtype,
                "semantic_type": column.semantic_type,
                "nullable": column.nullable,
                "missing_count": column.missing_count,
                "unique_count": column.unique_count,
                "stats": column.stats_json,
            }
            for column in columns
        ],
    }


def _eda_csv(profile: dict[str, Any]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "column",
            "dtype",
            "semantic_type",
            "nullable",
            "missing",
            "missing_pct",
            "unique",
            "mean",
            "median",
            "std",
            "min",
            "max",
            "q1",
            "q3",
            "skew",
        ]
    )
    for column in profile.get("columns", []):
        stats = column.get("stats", {})
        writer.writerow(
            [
                column.get("name"),
                column.get("dtype"),
                column.get("semantic_type"),
                column.get("nullable"),
                stats.get("missing"),
                stats.get("missing_pct"),
                stats.get("unique"),
                stats.get("mean"),
                stats.get("median"),
                stats.get("std"),
                stats.get("min"),
                stats.get("max"),
                stats.get("q1"),
                stats.get("q3"),
                stats.get("skew"),
            ]
        )
    return buffer.getvalue()


def generate_eda_report(
    db: Session,
    project: Project,
    user: User,
    version_id: int | None = None,
) -> dict[str, Any]:
    version = (
        get_version(db, project.id, version_id)
        if version_id is not None
        else latest_version(db, project.id)
    )
    if version is None:
        raise AppError(
            "Upload a dataset before generating an EDA report.",
            code="dataset_required",
            status_code=409,
        )
    profile = version.profile_json or {}
    payload = {
        "generated_at": utcnow().isoformat() + "Z",
        "project": {
            "id": project.id,
            "name": project.name,
            "goal": project.goal,
            "task_type": project.task_type,
            "target_column": project.target_column,
        },
        "dataset": {
            "version_id": version.id,
            "version_number": version.version_number,
            "filename": version.original_filename,
            "rows": version.row_count,
            "columns": version.column_count,
            "sha256": version.sha256,
            "profile_generated_at": profile.get("generated_at"),
        },
        "summary": {
            "shape": profile.get("shape"),
            "sampled_rows": profile.get("sampled_rows"),
            "duplicate_rows": profile.get("duplicate_rows"),
            "missing_cells": profile.get("missing_cells"),
            "memory_bytes": profile.get("memory_bytes"),
        },
        "columns": profile.get("columns", []),
        "correlations": profile.get("correlations", {}),
        "class_distribution": profile.get("class_distribution", {}),
        "warnings": profile.get("warnings", []),
        "target_suggestions": profile.get("target_suggestions", []),
    }
    report_dir = storage.artifact_dir(
        user.id, project.id, "reports", f"eda-v{version.id}"
    )
    json_text = json.dumps(payload, indent=2, sort_keys=True, default=str)
    json_path, json_size, json_hash = storage.save_text(
        json_text, report_dir, f"eda_report_v{version.id}.json"
    )
    csv_path, csv_size, csv_hash = storage.save_text(
        _eda_csv(profile), report_dir, f"eda_summary_v{version.id}.csv"
    )
    stage = workflow_service.get_stage(db, project.id, "eda")
    run_id = stage.latest_run_id
    existing = {
        report.kind: report
        for report in db.scalars(
            select(Report).where(
                Report.project_id == project.id,
                Report.path.in_([json_path, csv_path]),
            )
        )
    }
    definitions = [
        (
            "json",
            f"{project.name} EDA report (v{version.version_number})",
            json_path,
            json_size,
            json_hash,
        ),
        (
            "csv",
            f"{project.name} EDA summary (v{version.version_number})",
            csv_path,
            csv_size,
            csv_hash,
        ),
    ]
    reports: list[dict[str, Any]] = []
    for kind, title, path, size, sha256 in definitions:
        report = existing.get(kind)
        if report is None:
            report = Report(
                project_id=project.id,
                stage_key="eda",
                run_id=run_id,
                kind=kind,
                title=title,
                path=path,
            )
            db.add(report)
        else:
            report.title = title
            report.run_id = run_id
            report.path = path
        db.flush()
        reports.append(
            {
                "id": report.id,
                "kind": kind,
                "title": title,
                "filename": path.rsplit("/", 1)[-1],
                "size": size,
                "sha256": sha256,
                "download_url": f"/api/v1/projects/{project.id}/reports/{report.id}/download",
            }
        )
    db.commit()
    return {
        "message": "EDA report generated.",
        "dataset": {
            "version_id": version.id,
            "version_number": version.version_number,
            "filename": version.original_filename,
        },
        "reports": reports,
    }


def confirm_target(
    db: Session,
    project: Project,
    version_id: int,
    target_column: str | None,
    positive_label: str | None,
) -> DatasetVersion:
    version = get_version(db, project.id, version_id)
    if project.task_type is None:
        raise AppError(
            "Save the problem definition before confirming a target.",
            code="problem_definition_required",
            status_code=409,
        )
    if target_column is not None:
        exists = db.scalar(
            select(DatasetColumn).where(
                DatasetColumn.dataset_version_id == version.id,
                DatasetColumn.name == target_column,
            )
        )
        if exists is None:
            raise AppError("Target column does not exist in this dataset.", code="invalid_target")
    if project.task_type in {"regression", "classification"} and not target_column:
        raise AppError(
            "This task requires a target column.", code="target_required", status_code=400
        )
    project.target_column = target_column
    project.positive_label = positive_label
    db.commit()

    stage = workflow_service.get_stage(db, project.id, "problem_definition")
    config = dict(stage.config_json or {})
    config.update({"target_column": target_column, "positive_label": positive_label})
    workflow_service.mark_stage_complete(
        db,
        stage,
        config=config,
        result={"target_column": target_column, "version_id": version.id},
        input_dataset_version_id=version.id,
    )
    return version


def latest_run_output(db: Session, project_id: int, stage_key: str) -> int | None:
    run = db.scalar(
        select(WorkflowRun)
        .where(WorkflowRun.project_id == project_id, WorkflowRun.stage_key == stage_key)
        .order_by(WorkflowRun.id.desc())
        .limit(1)
    )
    return run.output_dataset_version_id if run else None
