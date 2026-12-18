from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from app.core.errors import AppError

DATE_PARTS = {
    "year",
    "month",
    "day",
    "day_of_week",
    "quarter",
    "week_of_year",
    "is_weekend",
    "hour",
}
DEFAULT_DATE_PARTS = ["year", "month", "day_of_week"]
DEFAULT_FEATURE_SELECTION = {
    "method": "none",
    "k": 20,
    "variance_threshold": 0.0,
    "estimator": "linear",
}
DEFAULT_PREPROCESSING = {
    "numeric_imputation": "median",
    "categorical_imputation": "most_frequent",
    "scaling": "standard",
    "encoding": "onehot",
    "max_categories": 30,
    "feature_selection": DEFAULT_FEATURE_SELECTION,
}


def normalize_date_parts(value: Any) -> list[str]:
    if value is None:
        return list(DEFAULT_DATE_PARTS)
    if not isinstance(value, list) or not value:
        raise AppError(
            "Select at least one date component for each date feature.",
            code="invalid_date_parts",
        )
    parts: list[str] = []
    for raw in value:
        part = str(raw)
        if part not in DATE_PARTS:
            raise AppError(
                f"Unsupported date component '{part}'.",
                code="invalid_date_parts",
                details={"allowed": sorted(DATE_PARTS)},
            )
        if part not in parts:
            parts.append(part)
    return parts


def expand_feature_specs(config: dict[str, Any]) -> list[dict[str, Any]]:
    specs: list[dict[str, Any]] = []
    seen: set[str] = set()
    for feature in config.get("features", []):
        source = str(feature.get("name", ""))
        kind = feature.get("kind", "numeric")
        if not source:
            continue
        if kind == "datetime":
            for part in normalize_date_parts(feature.get("date_parts")):
                name = f"{source}__{part}"
                if name in seen:
                    raise AppError(
                        f"Derived date feature '{name}' is duplicated.",
                        code="invalid_feature",
                        details={"column": name},
                    )
                seen.add(name)
                specs.append(
                    {"name": name, "kind": "numeric", "source": source, "date_part": part}
                )
        else:
            if source in seen:
                raise AppError(
                    f"Feature column '{source}' is duplicated.",
                    code="invalid_feature",
                    details={"column": source},
                )
            seen.add(source)
            specs.append({"name": source, "kind": kind, "source": source})
    return specs


def _date_part_series(values: pd.Series, part: str) -> pd.Series:
    if part == "year":
        return values.dt.year
    if part == "month":
        return values.dt.month
    if part == "day":
        return values.dt.day
    if part == "day_of_week":
        return values.dt.dayofweek
    if part == "quarter":
        return values.dt.quarter
    if part == "week_of_year":
        return values.dt.isocalendar().week
    if part == "hour":
        return values.dt.hour
    if part == "is_weekend":
        result = (values.dt.dayofweek >= 5).astype("Float64")
        result[values.isna()] = pd.NA
        return result
    raise AppError(f"Unsupported date component '{part}'.", code="invalid_date_parts")


def prepare_features(frame: pd.DataFrame, config: dict[str, Any]) -> pd.DataFrame:
    specs = expand_feature_specs(config)
    if not specs:
        raise AppError("No valid feature columns are configured.", code="features_required")
    sources = {spec["source"] for spec in specs}
    missing = [name for name in sources if name not in frame.columns]
    if missing:
        raise AppError(
            "The dataset is missing configured feature columns.",
            code="feature_columns_missing",
            details={"columns": missing},
        )

    columns: dict[str, pd.Series] = {}
    for feature in config.get("features", []):
        source = str(feature.get("name", ""))
        if not source:
            continue
        kind = feature.get("kind", "numeric")
        if kind == "datetime":
            parsed = pd.to_datetime(
                frame[source], errors="coerce", format="mixed", utc=False
            )
            for part in normalize_date_parts(feature.get("date_parts")):
                name = f"{source}__{part}"
                columns[name] = pd.to_numeric(_date_part_series(parsed, part), errors="coerce")
        elif kind == "numeric":
            columns[source] = pd.to_numeric(frame[source], errors="coerce")
        else:
            values = frame[source]
            columns[source] = pd.Series(
                np.where(values.isna(), None, values.astype(str)),
                index=frame.index,
                dtype=object,
            )
    return pd.DataFrame(columns, index=frame.index)
