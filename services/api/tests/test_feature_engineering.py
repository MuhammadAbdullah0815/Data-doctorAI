from __future__ import annotations

import pandas as pd
import pytest

from app.core.errors import AppError
from app.services.feature_engineering import prepare_features
from app.services.modeling import build_pipeline, feature_importance


def _frame() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "age": [21, 35, 42, 28, 51, 33, 46, 24, 39, 58, 31, 44],
            "income": [30, 55, 68, 41, 82, 49, 73, 35, 61, 91, 45, 70],
            "segment": ["a", "b", "a", "b", "a", "c", "a", "b", "c", "a", "b", "c"],
            "signup_date": [
                "2022-01-03",
                "2022-02-04",
                "2022-03-05",
                "2022-04-06",
                "2022-05-07",
                "2021-06-08",
                "2021-07-10",
                "2022-08-10",
                "2022-09-11",
                "2022-10-12",
                "2022-11-13",
                "2022-12-14",
            ],
            "target": [0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1],
        }
    )


def _config(
    method: str = "none", *, k: int = 4, estimator: str = "linear"
) -> dict:
    return {
        "features": [
            {"name": "age", "kind": "numeric"},
            {"name": "segment", "kind": "categorical"},
            {
                "name": "signup_date",
                "kind": "datetime",
                "date_parts": ["year", "month", "day_of_week", "is_weekend"],
            },
        ],
        "preprocessing": {
            "numeric_imputation": "median",
            "categorical_imputation": "most_frequent",
            "scaling": "standard",
            "encoding": "onehot",
            "max_categories": 30,
            "feature_selection": {
                "method": method,
                "k": k,
                "variance_threshold": 0.0,
                "estimator": estimator,
            },
        },
    }


def test_prepare_features_expands_dates() -> None:
    prepared = prepare_features(_frame(), _config())
    assert list(prepared.columns) == [
        "age",
        "segment",
        "signup_date__year",
        "signup_date__month",
        "signup_date__day_of_week",
        "signup_date__is_weekend",
    ]
    assert prepared["signup_date__year"].iloc[0] == 2022
    assert prepared["signup_date__month"].iloc[1] == 2
    assert prepared["signup_date__day_of_week"].iloc[0] == 0
    assert prepared["signup_date__is_weekend"].iloc[5] == 0
    assert prepared["signup_date__is_weekend"].iloc[6] == 1


def test_prepare_features_rejects_unknown_date_part() -> None:
    config = _config()
    config["features"][2]["date_parts"] = ["year", "fortnight"]
    with pytest.raises(AppError) as error:
        prepare_features(_frame(), config)
    assert error.value.code == "invalid_date_parts"


@pytest.mark.parametrize("method", ["variance", "select_k_best", "mutual_info", "rfe", "model"])
def test_build_pipeline_handles_feature_selection(method: str) -> None:
    frame = _frame()
    config = _config(method)
    pipeline = build_pipeline(
        "classification",
        "logistic_regression",
        {},
        config,
        42,
    )
    pipeline.fit(prepare_features(frame, config), frame["target"])
    predictions = pipeline.predict(prepare_features(frame, config))
    assert len(predictions) == len(frame)
    if method != "variance":
        selector = pipeline.named_steps["selector"]
        assert 1 <= int(selector.get_support().sum()) <= 4
    importance = feature_importance(pipeline)
    assert importance
    assert all("numeric__" not in item["feature"] for item in importance)


def test_tree_selection_estimator() -> None:
    frame = _frame()
    config = _config("model", k=3, estimator="tree")
    pipeline = build_pipeline(
        "classification",
        "random_forest",
        {"n_estimators": 20},
        config,
        42,
    )
    pipeline.fit(prepare_features(frame, config), frame["target"])
    assert len(pipeline.predict(prepare_features(frame, config))) == len(frame)


def test_supervised_selection_rejected_for_clustering() -> None:
    config = _config("mutual_info")
    with pytest.raises(AppError) as error:
        build_pipeline("clustering", "kmeans", {}, config, 42)
    assert error.value.code == "invalid_feature_selection"
