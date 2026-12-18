from __future__ import annotations

import io
import math
from functools import partial
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import DBSCAN, KMeans
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import (
    ExtraTreesClassifier,
    ExtraTreesRegressor,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    IsolationForest,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.feature_selection import (
    RFE,
    SelectFromModel,
    SelectKBest,
    VarianceThreshold,
    f_classif,
    f_regression,
    mutual_info_classif,
    mutual_info_regression,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    calinski_harabasz_score,
    classification_report,
    confusion_matrix,
    davies_bouldin_score,
    explained_variance_score,
    f1_score,
    log_loss,
    mean_absolute_error,
    mean_absolute_percentage_error,
    mean_squared_error,
    precision_recall_curve,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
    silhouette_score,
)
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor, LocalOutlierFactor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, OrdinalEncoder, RobustScaler, StandardScaler
from sklearn.svm import OneClassSVM
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.time import utcnow
from app.models import (
    DatasetSplit,
    Experiment,
    FeatureConfiguration,
    ModelArtifact,
    ModelMetric,
    Project,
    TrainingRun,
    User,
    WorkflowRun,
)
from app.services import jobs as job_service
from app.services import splits as split_service
from app.services import workflow as workflow_service
from app.services.feature_engineering import expand_feature_specs, prepare_features
from app.services.storage import storage


def _jsonable(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(key): _jsonable(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(item) for item in value]
    if isinstance(value, np.ndarray):
        return _jsonable(value.tolist())
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return None if not np.isfinite(value) else float(value)
    if isinstance(value, np.bool_):
        return bool(value)
    if isinstance(value, float):
        return None if not math.isfinite(value) else value
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    return value


def _safe_metric(value: Any) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


MODEL_CATALOG: dict[str, list[dict[str, Any]]] = {
    "classification": [
        {
            "key": "logistic_regression",
            "name": "Logistic regression",
            "description": "Fast, interpretable linear baseline with balanced class weights.",
            "family": "linear",
            "default_params": {"C": 1.0, "max_iter": 2000, "class_weight": "balanced"},
            "param_grid": {"model__C": [0.01, 0.1, 1.0, 10.0]},
            "scoring": "f1_weighted",
        },
        {
            "key": "random_forest",
            "name": "Random forest",
            "description": "Robust nonlinear ensemble with feature importance estimates.",
            "family": "tree_ensemble",
            "default_params": {
                "n_estimators": 250,
                "min_samples_leaf": 1,
                "class_weight": "balanced_subsample",
            },
            "param_grid": {
                "model__n_estimators": [150, 300, 500],
                "model__max_depth": [None, 10, 20],
                "model__min_samples_leaf": [1, 3, 5],
            },
            "scoring": "f1_weighted",
        },
        {
            "key": "gradient_boosting",
            "name": "Gradient boosting",
            "description": "Strong tabular learner using histogram-based boosted trees.",
            "family": "boosting",
            "default_params": {"max_iter": 200, "learning_rate": 0.08, "max_leaf_nodes": 31},
            "param_grid": {
                "model__learning_rate": [0.03, 0.08, 0.15],
                "model__max_iter": [150, 300],
                "model__max_leaf_nodes": [15, 31, 63],
            },
            "scoring": "f1_weighted",
        },
        {
            "key": "extra_trees",
            "name": "Extra trees",
            "description": "Randomized tree ensemble that often generalizes well on noisy data.",
            "family": "tree_ensemble",
            "default_params": {"n_estimators": 250, "class_weight": "balanced"},
            "param_grid": {
                "model__n_estimators": [150, 300, 500],
                "model__max_depth": [None, 10, 20],
            },
            "scoring": "f1_weighted",
        },
        {
            "key": "decision_tree",
            "name": "Decision tree",
            "description": "Highly interpretable single tree; useful as an explainable baseline.",
            "family": "tree",
            "default_params": {"max_depth": 8, "class_weight": "balanced"},
            "param_grid": {
                "model__max_depth": [3, 5, 8, 12, None],
                "model__min_samples_leaf": [1, 3, 8],
            },
            "scoring": "f1_weighted",
        },
        {
            "key": "knn",
            "name": "K-nearest neighbors",
            "description": "Instance-based learner that captures local structure.",
            "family": "instance",
            "default_params": {"n_neighbors": 7},
            "param_grid": {"model__n_neighbors": [3, 5, 7, 11, 15]},
            "scoring": "f1_weighted",
        },
        {
            "key": "dummy_classifier",
            "name": "Baseline classifier",
            "description": "Predicts the most frequent class; a sanity-check baseline.",
            "family": "baseline",
            "default_params": {"strategy": "prior"},
            "param_grid": {},
            "scoring": "f1_weighted",
        },
    ],
    "regression": [
        {
            "key": "ridge",
            "name": "Ridge regression",
            "description": "Regularized linear model that handles correlated predictors well.",
            "family": "linear",
            "default_params": {"alpha": 1.0},
            "param_grid": {"model__alpha": [0.01, 0.1, 1.0, 10.0, 100.0]},
            "scoring": "r2",
        },
        {
            "key": "random_forest",
            "name": "Random forest",
            "description": "Nonlinear ensemble with feature importance estimates.",
            "family": "tree_ensemble",
            "default_params": {"n_estimators": 250, "min_samples_leaf": 1},
            "param_grid": {
                "model__n_estimators": [150, 300, 500],
                "model__max_depth": [None, 10, 20],
                "model__min_samples_leaf": [1, 3, 5],
            },
            "scoring": "r2",
        },
        {
            "key": "gradient_boosting",
            "name": "Gradient boosting",
            "description": "Boosted trees for strong tabular regression performance.",
            "family": "boosting",
            "default_params": {"max_iter": 200, "learning_rate": 0.08, "max_leaf_nodes": 31},
            "param_grid": {
                "model__learning_rate": [0.03, 0.08, 0.15],
                "model__max_iter": [150, 300],
                "model__max_leaf_nodes": [15, 31, 63],
            },
            "scoring": "r2",
        },
        {
            "key": "extra_trees",
            "name": "Extra trees",
            "description": "Randomized tree ensemble with strong variance control.",
            "family": "tree_ensemble",
            "default_params": {"n_estimators": 250},
            "param_grid": {
                "model__n_estimators": [150, 300, 500],
                "model__max_depth": [None, 10, 20],
            },
            "scoring": "r2",
        },
        {
            "key": "decision_tree",
            "name": "Decision tree",
            "description": "Interpretable single-tree regression baseline.",
            "family": "tree",
            "default_params": {"max_depth": 8},
            "param_grid": {
                "model__max_depth": [3, 5, 8, 12, None],
                "model__min_samples_leaf": [1, 3, 8],
            },
            "scoring": "r2",
        },
        {
            "key": "knn",
            "name": "K-nearest neighbors",
            "description": "Local instance-based regression.",
            "family": "instance",
            "default_params": {"n_neighbors": 7},
            "param_grid": {"model__n_neighbors": [3, 5, 7, 11, 15]},
            "scoring": "r2",
        },
        {
            "key": "linear_regression",
            "name": "Linear regression",
            "description": "Ordinary least squares baseline with no regularization.",
            "family": "linear",
            "default_params": {},
            "param_grid": {},
            "scoring": "r2",
        },
        {
            "key": "dummy_regressor",
            "name": "Baseline regressor",
            "description": "Predicts the training mean; a sanity-check baseline.",
            "family": "baseline",
            "default_params": {"strategy": "mean"},
            "param_grid": {},
            "scoring": "r2",
        },
    ],
    "clustering": [
        {
            "key": "kmeans",
            "name": "K-means",
            "description": "Partitions observations into centroid-based clusters.",
            "family": "centroid",
            "default_params": {"n_clusters": 3, "n_init": 10},
            "param_grid": {"model__n_clusters": [2, 3, 4, 5, 6, 8]},
            "scoring": "silhouette",
        },
        {
            "key": "dbscan",
            "name": "DBSCAN",
            "description": (
                "Density-based clustering that can discover irregular clusters and noise."
            ),
            "family": "density",
            "default_params": {"eps": 0.8, "min_samples": 5},
            "param_grid": {},
            "scoring": "silhouette",
        },
    ],
    "anomaly_detection": [
        {
            "key": "isolation_forest",
            "name": "Isolation forest",
            "description": "Isolates rare observations using randomized tree partitions.",
            "family": "ensemble",
            "default_params": {"contamination": "auto", "n_estimators": 200},
            "param_grid": {
                "model__n_estimators": [100, 200, 400],
                "model__contamination": ["auto", 0.01, 0.03, 0.05, 0.1],
            },
            "scoring": None,
        },
        {
            "key": "local_outlier_factor",
            "name": "Local outlier factor",
            "description": "Flags points with unusually low local density.",
            "family": "neighbor",
            "default_params": {"n_neighbors": 20, "contamination": "auto"},
            "param_grid": {
                "model__n_neighbors": [10, 20, 35],
                "model__contamination": ["auto", 0.01, 0.03, 0.05],
            },
            "scoring": None,
        },
        {
            "key": "one_class_svm",
            "name": "One-class SVM",
            "description": "Learns a boundary around normal observations.",
            "family": "svm",
            "default_params": {"nu": 0.05, "kernel": "rbf", "gamma": "scale"},
            "param_grid": {
                "model__nu": [0.01, 0.03, 0.05, 0.1],
                "model__gamma": ["scale", "auto"],
            },
            "scoring": None,
        },
    ],
}


def catalog_for(task_type: str) -> list[dict[str, Any]]:
    if task_type not in MODEL_CATALOG:
        raise AppError("Unsupported task type.", code="invalid_task_type")
    return MODEL_CATALOG[task_type]


def get_model_definition(task_type: str, algorithm_key: str) -> dict[str, Any]:
    for item in catalog_for(task_type):
        if item["key"] == algorithm_key:
            return item
    raise AppError(
        f"Model '{algorithm_key}' is not available for {task_type}.",
        code="invalid_algorithm",
        details={"supported": [item["key"] for item in catalog_for(task_type)]},
    )


def recommendations(
    task_type: str, row_count: int, class_count: int | None
) -> list[dict[str, Any]]:
    catalog = catalog_for(task_type)
    ranked: list[dict[str, Any]] = []
    for item in catalog:
        score = 0
        key = item["key"]
        if task_type == "classification":
            if key == "logistic_regression":
                score = 95 if row_count < 50_000 else 75
            elif key == "random_forest":
                score = 92 if row_count >= 500 else 80
            elif key == "gradient_boosting":
                score = 90 if row_count >= 2_000 else 72
            elif key == "extra_trees":
                score = 78
            elif key == "decision_tree":
                score = 65
            elif key == "knn":
                score = 60 if row_count < 20_000 else 35
            else:
                score = 40
            if class_count and class_count > 10:
                score -= 10 if key in {"knn", "decision_tree"} else 0
        elif task_type == "regression":
            if key == "ridge":
                score = 85 if row_count < 50_000 else 70
            elif key == "random_forest":
                score = 93 if row_count >= 300 else 78
            elif key == "gradient_boosting":
                score = 91 if row_count >= 2_000 else 75
            elif key == "extra_trees":
                score = 79
            elif key == "decision_tree":
                score = 65
            elif key == "knn":
                score = 55 if row_count < 20_000 else 30
            else:
                score = 40
        elif task_type == "clustering":
            score = 90 if key == "kmeans" else 70
        else:
            score = 90 if key == "isolation_forest" else 70
        ranked.append({**item, "recommendation_score": score})
    ranked.sort(key=lambda item: item["recommendation_score"], reverse=True)
    return ranked


def _feature_names(config: dict[str, Any]) -> tuple[list[str], list[str]]:
    specs = expand_feature_specs(config)
    numeric = [item["name"] for item in specs if item["kind"] == "numeric"]
    categorical = [item["name"] for item in specs if item["kind"] != "numeric"]
    return numeric, categorical


def build_preprocessor(config: dict[str, Any]) -> ColumnTransformer:
    preprocessing = config.get("preprocessing") or {}
    numeric, categorical = _feature_names(config)
    transformers: list[tuple[str, Any, list[str]]] = []
    if numeric:
        numeric_steps: list[tuple[str, Any]] = [
            (
                "imputer",
                SimpleImputer(
                    strategy=preprocessing.get("numeric_imputation", "median"),
                    fill_value=0,
                ),
            )
        ]
        scaling = preprocessing.get("scaling", "standard")
        if scaling == "standard":
            numeric_steps.append(("scaler", StandardScaler()))
        elif scaling == "robust":
            numeric_steps.append(("scaler", RobustScaler()))
        transformers.append(("numeric", Pipeline(numeric_steps), numeric))
    if categorical:
        categorical_steps: list[tuple[str, Any]] = [
            (
                "imputer",
                SimpleImputer(
                    strategy=preprocessing.get("categorical_imputation", "most_frequent"),
                    fill_value="missing",
                ),
            )
        ]
        encoding = preprocessing.get("encoding", "onehot")
        if encoding == "ordinal":
            categorical_steps.append(
                (
                    "encoder",
                    OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1),
                )
            )
        else:
            categorical_steps.append(
                (
                    "encoder",
                    OneHotEncoder(
                        handle_unknown="ignore",
                        sparse_output=False,
                        max_categories=int(preprocessing.get("max_categories", 30)),
                    ),
                )
            )
        transformers.append(("categorical", Pipeline(categorical_steps), categorical))
    if not transformers:
        raise AppError("No valid feature columns are configured.", code="features_required")
    return ColumnTransformer(transformers, remainder="drop", verbose_feature_names_out=True)


def build_estimator(
    task_type: str,
    algorithm_key: str,
    hyperparameters: dict[str, Any],
    seed: int,
) -> Any:
    get_model_definition(task_type, algorithm_key)
    params = dict(hyperparameters)
    random_state_algorithms = {
        "logistic_regression",
        "random_forest",
        "gradient_boosting",
        "extra_trees",
        "decision_tree",
        "dummy_classifier",
        "kmeans",
        "isolation_forest",
    }
    if algorithm_key in random_state_algorithms:
        params.setdefault("random_state", seed)
    if task_type == "classification":
        mapping = {
            "logistic_regression": (LogisticRegression, {"max_iter": 2000}),
            "random_forest": (RandomForestClassifier, {"n_estimators": 250, "n_jobs": -1}),
            "gradient_boosting": (HistGradientBoostingClassifier, {}),
            "extra_trees": (ExtraTreesClassifier, {"n_estimators": 250, "n_jobs": -1}),
            "decision_tree": (DecisionTreeClassifier, {}),
            "knn": (KNeighborsClassifier, {}),
            "dummy_classifier": (DummyClassifier, {}),
        }
    elif task_type == "regression":
        mapping = {
            "ridge": (Ridge, {}),
            "random_forest": (RandomForestRegressor, {"n_estimators": 250, "n_jobs": -1}),
            "gradient_boosting": (HistGradientBoostingRegressor, {}),
            "extra_trees": (ExtraTreesRegressor, {"n_estimators": 250, "n_jobs": -1}),
            "decision_tree": (DecisionTreeRegressor, {}),
            "knn": (KNeighborsRegressor, {}),
            "linear_regression": (LinearRegression, {}),
            "dummy_regressor": (DummyRegressor, {}),
        }
    elif task_type == "clustering":
        mapping = {
            "kmeans": (KMeans, {"n_init": 10}),
            "dbscan": (DBSCAN, {}),
        }
    else:
        mapping = {
            "isolation_forest": (IsolationForest, {"n_estimators": 200}),
            "local_outlier_factor": (LocalOutlierFactor, {"novelty": True}),
            "one_class_svm": (OneClassSVM, {}),
        }
    if algorithm_key not in mapping:
        raise AppError("Unsupported algorithm.", code="invalid_algorithm")
    cls, defaults = mapping[algorithm_key]
    for key, value in defaults.items():
        params.setdefault(key, value)
    return cls(**params)


def _selection_estimator(task_type: str, estimator: str, seed: int) -> Any:
    if estimator == "tree":
        if task_type == "classification":
            return RandomForestClassifier(
                n_estimators=80,
                class_weight="balanced_subsample",
                n_jobs=-1,
                random_state=seed,
            )
        return RandomForestRegressor(n_estimators=80, n_jobs=-1, random_state=seed)
    if task_type == "classification":
        return LogisticRegression(
            max_iter=1000,
            class_weight="balanced",
            random_state=seed,
        )
    return Ridge(alpha=1.0)


def build_selector(
    task_type: str,
    feature_config: dict[str, Any],
    seed: int,
) -> Any | None:
    preprocessing = feature_config.get("preprocessing") or {}
    selection = preprocessing.get("feature_selection") or {}
    method = str(selection.get("method", "none"))
    if method in {"none", ""}:
        return None
    try:
        threshold = float(selection.get("variance_threshold", 0.0))
    except (TypeError, ValueError):
        threshold = 0.0
    if method == "variance":
        return VarianceThreshold(threshold=threshold)
    if task_type not in {"classification", "regression"}:
        raise AppError(
            "Supervised feature selection requires a classification or regression target.",
            code="invalid_feature_selection",
        )
    try:
        k = int(selection.get("k", 20))
    except (TypeError, ValueError):
        k = 20
    k = max(1, min(k, 200))
    if method in {"select_k_best", "mutual_info"}:
        if task_type == "classification":
            score_func = (
                f_classif if method == "select_k_best" else mutual_info_classif
            )
        else:
            score_func = (
                f_regression if method == "select_k_best" else mutual_info_regression
            )
        if method == "mutual_info":
            score_func = partial(score_func, random_state=seed)
        return SelectKBest(score_func=score_func, k=k)
    estimator_name = str(selection.get("estimator", "linear"))
    if estimator_name not in {"linear", "tree"}:
        estimator_name = "linear"
    selection_estimator = _selection_estimator(task_type, estimator_name, seed)
    if method == "rfe":
        return RFE(estimator=selection_estimator, n_features_to_select=k, step=0.1)
    if method == "model":
        return SelectFromModel(
            estimator=selection_estimator,
            max_features=k,
            threshold=-np.inf,
        )
    raise AppError(
        f"Unknown feature selection method '{method}'.",
        code="invalid_feature_selection",
    )


def build_pipeline(
    task_type: str,
    algorithm_key: str,
    hyperparameters: dict[str, Any],
    feature_config: dict[str, Any],
    seed: int,
) -> Pipeline:
    steps: list[tuple[str, Any]] = [("preprocessor", build_preprocessor(feature_config))]
    selector = build_selector(task_type, feature_config, seed)
    if selector is not None:
        steps.append(("selector", selector))
    steps.append(
        ("model", build_estimator(task_type, algorithm_key, hyperparameters, seed))
    )
    return Pipeline(steps)


def _prepare_features(
    frame: pd.DataFrame, config: dict[str, Any]
) -> pd.DataFrame:
    return prepare_features(frame, config)


def _base_figure(title: str) -> dict[str, Any]:
    return {
        "data": [],
        "layout": {
            "title": {"text": title},
            "margin": {"l": 50, "r": 20, "t": 50, "b": 50},
            "paper_bgcolor": "rgba(0,0,0,0)",
            "plot_bgcolor": "rgba(0,0,0,0)",
        },
    }


def _confusion_figure(matrix: Any, labels: list[str]) -> dict[str, Any]:
    figure = _base_figure("Confusion matrix")
    figure["data"] = [
        {
            "type": "heatmap",
            "z": matrix.tolist(),
            "x": labels,
            "y": labels,
            "colorscale": "Blues",
            "text": matrix.tolist(),
            "texttemplate": "%{text}",
            "showscale": True,
        }
    ]
    figure["layout"]["xaxis"] = {"title": {"text": "Predicted"}}
    figure["layout"]["yaxis"] = {"title": {"text": "Actual"}, "autorange": "reversed"}
    return figure


def _importance_figure(items: list[dict[str, Any]]) -> dict[str, Any]:
    figure = _base_figure("Feature importance")
    subset = list(reversed(items[:20]))
    figure["data"] = [
        {
            "type": "bar",
            "orientation": "h",
            "x": [item["importance"] for item in subset],
            "y": [item["feature"] for item in subset],
            "marker": {"color": "#0f766e"},
        }
    ]
    figure["layout"]["height"] = max(260, 22 * len(subset) + 120)
    figure["layout"]["margin"] = {"l": 180, "r": 20, "t": 50, "b": 40}
    return figure


def feature_importance(pipeline: Pipeline) -> list[dict[str, Any]]:
    preprocessor = pipeline.named_steps.get("preprocessor")
    model = pipeline.named_steps.get("model")
    if preprocessor is None or model is None:
        return []
    try:
        names = list(preprocessor.get_feature_names_out())
    except Exception:  # noqa: BLE001
        return []
    selector = pipeline.named_steps.get("selector")
    if selector is not None:
        try:
            support = np.asarray(selector.get_support(), dtype=bool)
            if len(support) and len(support) == len(names):
                names = [name for name, keep in zip(names, support, strict=True) if keep]
        except Exception:  # noqa: BLE001
            return []
    values: np.ndarray | None = None
    if hasattr(model, "feature_importances_"):
        values = np.asarray(model.feature_importances_, dtype=float)
    elif hasattr(model, "coef_"):
        coefficients = np.asarray(model.coef_, dtype=float)
        if coefficients.ndim > 1:
            values = np.abs(coefficients).mean(axis=0)
        else:
            values = np.abs(coefficients)
    if values is None or len(values) != len(names):
        return []
    cleaned = [
        name.replace("numeric__", "").replace("categorical__", "").replace("remainder__", "")
        for name in names
    ]
    items = [
        {"feature": cleaned[index], "importance": float(values[index])}
        for index in range(len(names))
        if math.isfinite(float(values[index]))
    ]
    items.sort(key=lambda item: item["importance"], reverse=True)
    return items[:30]


def evaluate_predictions(
    *,
    task_type: str,
    y_true: pd.Series | None,
    predictions: np.ndarray,
    probabilities: np.ndarray | None,
    labels: list[Any] | None,
    positive_label: Any = None,
    X: pd.DataFrame | None = None,
    pipeline: Pipeline | None = None,
) -> dict[str, Any]:
    figures: dict[str, Any] = {}
    metrics: dict[str, float | None] = {}
    primary_name = "score"
    primary_value: float | None = None
    warnings: list[str] = []
    confusion: list[list[int]] | None = None
    report: list[dict[str, Any]] = []
    class_names = [str(label) for label in labels] if labels is not None else []

    if task_type == "classification" and y_true is not None:
        accuracy = _safe_metric(accuracy_score(y_true, predictions))
        balanced = _safe_metric(balanced_accuracy_score(y_true, predictions))
        precision = _safe_metric(
            precision_score(y_true, predictions, average="weighted", zero_division=0)
        )
        recall = _safe_metric(
            recall_score(y_true, predictions, average="weighted", zero_division=0)
        )
        f1 = _safe_metric(f1_score(y_true, predictions, average="weighted", zero_division=0))
        metrics = {
            "accuracy": accuracy,
            "balanced_accuracy": balanced,
            "precision_weighted": precision,
            "recall_weighted": recall,
            "f1_weighted": f1,
        }
        primary_name = "f1_weighted"
        primary_value = f1
        if probabilities is not None and labels is not None:
            try:
                if len(labels) == 2:
                    positive_index = 1
                    if positive_label is not None and str(positive_label) in class_names:
                        positive_index = class_names.index(str(positive_label))
                    metrics["roc_auc"] = _safe_metric(
                        roc_auc_score(
                            (y_true.astype(str) == class_names[positive_index]).astype(int),
                            probabilities[:, positive_index],
                        )
                    )
                    metrics["log_loss"] = _safe_metric(
                        log_loss(y_true, probabilities, labels=labels)
                    )
                    curve = roc_curve(
                        (y_true.astype(str) == class_names[positive_index]).astype(int),
                        probabilities[:, positive_index],
                    )
                    roc = _base_figure("ROC curve")
                    roc["data"] = [
                        {
                            "type": "scatter",
                            "mode": "lines",
                            "x": curve[0].tolist(),
                            "y": curve[1].tolist(),
                            "name": f"AUC {metrics['roc_auc']:.3f}"
                            if metrics["roc_auc"] is not None
                            else "ROC",
                            "line": {"color": "#0f766e", "width": 3},
                        },
                        {
                            "type": "scatter",
                            "mode": "lines",
                            "x": [0, 1],
                            "y": [0, 1],
                            "name": "Chance",
                            "line": {"color": "#94a3b8", "dash": "dash"},
                        },
                    ]
                    roc["layout"]["xaxis"] = {"title": {"text": "False positive rate"}}
                    roc["layout"]["yaxis"] = {"title": {"text": "True positive rate"}}
                    figures["roc_curve"] = roc
                    pr = precision_recall_curve(
                        (y_true.astype(str) == class_names[positive_index]).astype(int),
                        probabilities[:, positive_index],
                    )
                    pr_figure = _base_figure("Precision-recall curve")
                    pr_figure["data"] = [
                        {
                            "type": "scatter",
                            "mode": "lines",
                            "x": pr[1].tolist(),
                            "y": pr[0].tolist(),
                            "line": {"color": "#7c3aed", "width": 3},
                        }
                    ]
                    pr_figure["layout"]["xaxis"] = {"title": {"text": "Recall"}}
                    pr_figure["layout"]["yaxis"] = {"title": {"text": "Precision"}}
                    figures["precision_recall_curve"] = pr_figure
                else:
                    metrics["roc_auc_ovr"] = _safe_metric(
                        roc_auc_score(
                            y_true,
                            probabilities,
                            labels=labels,
                            multi_class="ovr",
                            average="weighted",
                        )
                    )
                    metrics["log_loss"] = _safe_metric(
                        log_loss(y_true, probabilities, labels=labels)
                    )
            except Exception as exc:  # noqa: BLE001
                warnings.append(f"Probability metrics unavailable: {exc}")
        matrix = confusion_matrix(y_true, predictions, labels=labels)
        confusion = matrix.tolist()
        figures["confusion_matrix"] = _confusion_figure(matrix, class_names)
        try:
            report_dict = classification_report(
                y_true,
                predictions,
                labels=labels,
                output_dict=True,
                zero_division=0,
            )
            for key, value in report_dict.items():
                if isinstance(value, dict):
                    report.append(
                        {
                            "label": key,
                            "precision": _safe_metric(value.get("precision")),
                            "recall": _safe_metric(value.get("recall")),
                            "f1": _safe_metric(value.get("f1-score")),
                            "support": int(value.get("support", 0)),
                        }
                    )
        except Exception:  # noqa: BLE001
            report = []
    elif task_type == "regression" and y_true is not None:
        actual = pd.to_numeric(y_true, errors="coerce")
        predicted = pd.to_numeric(pd.Series(predictions), errors="coerce")
        mask = actual.notna() & predicted.notna()
        actual_values = actual[mask]
        predicted_values = predicted[mask]
        rmse = float(np.sqrt(mean_squared_error(actual_values, predicted_values)))
        metrics = {
            "r2": _safe_metric(r2_score(actual_values, predicted_values)),
            "rmse": _safe_metric(rmse),
            "mae": _safe_metric(mean_absolute_error(actual_values, predicted_values)),
            "median_ae": _safe_metric(
                np.median(np.abs(actual_values.to_numpy() - predicted_values.to_numpy()))
            ),
            "explained_variance": _safe_metric(
                explained_variance_score(actual_values, predicted_values)
            ),
        }
        if (actual_values != 0).mean() > 0.8:
            metrics["mape"] = _safe_metric(
                mean_absolute_percentage_error(actual_values, predicted_values)
            )
        primary_name = "r2"
        primary_value = metrics["r2"]
        sample = pd.DataFrame(
            {"actual": actual_values.to_numpy(), "predicted": predicted_values.to_numpy()}
        ).head(1000)
        scatter = _base_figure("Predicted vs actual")
        scatter["data"] = [
            {
                "type": "scatter",
                "mode": "markers",
                "x": sample["actual"].tolist(),
                "y": sample["predicted"].tolist(),
                "marker": {"color": "#0f766e", "opacity": 0.55, "size": 7},
                "name": "Predictions",
            }
        ]
        low = float(min(sample["actual"].min(), sample["predicted"].min()))
        high = float(max(sample["actual"].max(), sample["predicted"].max()))
        scatter["data"].append(
            {
                "type": "scatter",
                "mode": "lines",
                "x": [low, high],
                "y": [low, high],
                "line": {"color": "#94a3b8", "dash": "dash"},
                "name": "Ideal",
            }
        )
        scatter["layout"]["xaxis"] = {"title": {"text": "Actual"}}
        scatter["layout"]["yaxis"] = {"title": {"text": "Predicted"}}
        figures["predicted_vs_actual"] = scatter
        residuals = actual_values.to_numpy() - predicted_values.to_numpy()
        histogram = _base_figure("Residual distribution")
        histogram["data"] = [
            {
                "type": "histogram",
                "x": residuals.tolist(),
                "nbinsx": 30,
                "marker": {"color": "#7c3aed"},
            }
        ]
        histogram["layout"]["xaxis"] = {"title": {"text": "Residual"}}
        figures["residuals"] = histogram
    elif task_type == "clustering":
        unique = set(int(value) for value in np.unique(predictions))
        metrics = {
            "cluster_count": float(len(unique)),
            "noise_fraction": float(
                np.mean(np.asarray(predictions) == -1)
            ),
        }
        if len(unique - {-1}) >= 2 and len(predictions) > len(unique):
            try:
                mask = np.asarray(predictions) != -1
                if mask.sum() > len(unique) and len(set(np.asarray(predictions)[mask])) >= 2:
                    metrics["silhouette"] = _safe_metric(
                        silhouette_score(
                            (
                                pipeline.named_steps["preprocessor"].transform(X)
                                if pipeline is not None and X is not None
                                else np.asarray(X)
                            ),
                            np.asarray(predictions)[mask],
                        )
                    )
                    metrics["davies_bouldin"] = _safe_metric(
                        davies_bouldin_score(
                            (
                                pipeline.named_steps["preprocessor"].transform(X)
                                if pipeline is not None and X is not None
                                else np.asarray(X)
                            ),
                            np.asarray(predictions)[mask],
                        )
                    )
                    metrics["calinski_harabasz"] = _safe_metric(
                        calinski_harabasz_score(
                            (
                                pipeline.named_steps["preprocessor"].transform(X)
                                if pipeline is not None and X is not None
                                else np.asarray(X)
                            ),
                            np.asarray(predictions)[mask],
                        )
                    )
            except Exception as exc:  # noqa: BLE001
                warnings.append(f"Clustering metrics unavailable: {exc}")
        primary_name = "silhouette"
        primary_value = metrics.get("silhouette")
        figures["clusters"] = _cluster_figure(X, np.asarray(predictions), pipeline)
    elif task_type == "anomaly_detection":
        predictions_array = np.asarray(predictions)
        outlier_mask = predictions_array == -1
        metrics = {
            "outlier_count": float(int(outlier_mask.sum())),
            "outlier_fraction": float(outlier_mask.mean()),
        }
        if pipeline is not None and X is not None:
            try:
                model = pipeline.named_steps["model"]
                transformed = pipeline.named_steps["preprocessor"].transform(X)
                if model.__class__.__name__ == "LocalOutlierFactor":
                    scores = model.negative_outlier_factor_
                else:
                    scores = model.decision_function(transformed)
                metrics["mean_anomaly_score"] = _safe_metric(np.mean(scores))
                metrics["score_std"] = _safe_metric(np.std(scores))
                histogram = _base_figure("Anomaly score distribution")
                histogram["data"] = [
                    {"type": "histogram", "x": np.asarray(scores).tolist(), "nbinsx": 30}
                ]
                figures["anomaly_scores"] = histogram
            except Exception as exc:  # noqa: BLE001
                warnings.append(f"Anomaly scores unavailable: {exc}")
        primary_name = "outlier_fraction"
        primary_value = metrics["outlier_fraction"]
        figures["clusters"] = _cluster_figure(X, predictions_array, pipeline)

    if pipeline is not None:
        importance = feature_importance(pipeline)
        if importance:
            figures["feature_importance"] = _importance_figure(importance)
    return {
        "task_type": task_type,
        "metrics": {key: value for key, value in metrics.items() if value is not None},
        "primary_metric": {"name": primary_name, "value": primary_value},
        "classes": class_names,
        "confusion_matrix": confusion,
        "classification_report": report,
        "figures": figures,
        "feature_importance": feature_importance(pipeline) if pipeline is not None else [],
        "warnings": warnings,
    }


def _cluster_figure(
    X: pd.DataFrame | None, labels: np.ndarray, pipeline: Pipeline | None
) -> dict[str, Any]:
    figure = _base_figure("Cluster projection (PCA)")
    figure["data"] = []
    if X is None or len(X) == 0:
        return figure
    try:
        matrix = (
            pipeline.named_steps["preprocessor"].transform(X)
            if pipeline is not None
            else np.asarray(X, dtype=float)
        )
        sample = np.asarray(matrix)
        if sample.shape[0] > 2500:
            rng = np.random.default_rng(42)
            positions = rng.choice(sample.shape[0], size=2500, replace=False)
            sample = sample[positions]
            labels = labels[positions]
        projection = PCA(n_components=2, random_state=42).fit_transform(sample)
        groups = [str(value) for value in labels]
        figure["data"] = [
            {
                "type": "scatter",
                "mode": "markers",
                "x": projection[:, 0].tolist(),
                "y": projection[:, 1].tolist(),
                "text": groups,
                "marker": {"size": 6, "opacity": 0.7},
            }
        ]
        figure["layout"]["xaxis"] = {"title": {"text": "PC 1"}}
        figure["layout"]["yaxis"] = {"title": {"text": "PC 2"}}
    except Exception:  # noqa: BLE001
        return figure
    return figure


def _save_artifact(
    db: Session,
    project: Project,
    *,
    training_run_id: int | None,
    kind: str,
    filename: str,
    data: bytes,
) -> ModelArtifact:
    relative_dir = storage.artifact_dir(
        project.user_id, project.id, "models", training_run_id or "shared"
    )
    relative_path, size, sha256 = storage.save_bytes(data, relative_dir, filename)
    artifact = ModelArtifact(
        project_id=project.id,
        training_run_id=training_run_id,
        kind=kind,
        filename=filename,
        path=relative_path,
        size=size,
        sha256=sha256,
    )
    db.add(artifact)
    return artifact


def _prediction_frame(
    X: pd.DataFrame,
    y_true: pd.Series | None,
    predictions: np.ndarray,
    probabilities: np.ndarray | None,
    labels: list[Any] | None,
) -> pd.DataFrame:
    output = pd.DataFrame({"row_index": X.index.to_numpy(), "prediction": predictions})
    if y_true is not None:
        output["actual"] = y_true.to_numpy()
    if probabilities is not None and labels is not None:
        for index, label in enumerate(labels):
            output[f"probability_{label}"] = probabilities[:, index]
    return output


def train_experiment(
    db: Session,
    project: Project,
    experiment: Experiment,
    *,
    progress: Any,
    job_id: int | None = None,
) -> dict[str, Any]:
    feature_config = (
        db.get(FeatureConfiguration, experiment.feature_config_id)
        if experiment.feature_config_id
        else None
    )
    split = db.get(DatasetSplit, experiment.split_id) if experiment.split_id else None
    if feature_config is None or split is None:
        raise AppError(
            "Experiment is missing its feature configuration or split.",
            code="experiment_incomplete",
        )
    frame = split_service.load_split_frame(split)
    config = feature_config.config_json
    train_frame = frame[frame["_split"] == "train"]
    validation_frame = frame[frame["_split"] == "validation"]
    if train_frame.empty or validation_frame.empty:
        raise AppError("Split partitions are empty.", code="split_invalid")
    X_train = _prepare_features(train_frame, config)
    X_validation = _prepare_features(validation_frame, config)
    target = config.get("target_column")
    y_train = train_frame[target] if target else None
    y_validation = validation_frame[target] if target else None
    progress(10, "Preparing leakage-safe pipeline")
    pipeline = build_pipeline(
        experiment.task_type,
        experiment.algorithm_key,
        experiment.hyperparameters_json,
        config,
        experiment.run_id,
    )
    progress(25, f"Training {experiment.algorithm_key}")
    pipeline.fit(X_train, y_train)
    progress(65, "Scoring validation split")
    predictions = pipeline.predict(X_validation)
    probabilities = (
        pipeline.predict_proba(X_validation) if hasattr(pipeline, "predict_proba") else None
    )
    labels = list(pipeline.classes_) if hasattr(pipeline, "classes_") else None
    evaluation = evaluate_predictions(
        task_type=experiment.task_type,
        y_true=y_validation,
        predictions=predictions,
        probabilities=probabilities,
        labels=labels,
        positive_label=project.positive_label,
        X=X_validation,
        pipeline=pipeline,
    )
    metrics = evaluation["metrics"]
    prediction_frame = _prediction_frame(
        X_validation, y_validation, predictions, probabilities, labels
    )
    buffer = io.BytesIO()
    joblib.dump(pipeline, buffer)
    model_bytes = buffer.getvalue()
    return {
        "evaluation": evaluation,
        "prediction_frame": prediction_frame,
        "model_bytes": model_bytes,
        "classes": labels or [],
        "feature_names": [
            item["feature"] for item in evaluation.get("feature_importance", [])
        ],
        "rows": {"train": len(train_frame), "validation": len(validation_frame)},
        "metrics": metrics,
    }


def serialize_training_output(
    db: Session,
    project: Project,
    training_run: TrainingRun,
    output: dict[str, Any],
) -> dict[str, Any]:
    project = db.get(Project, project.id)
    if project is None:
        raise AppError("Project not found.", code="project_not_found")
    evaluation = output["evaluation"]
    model_artifact = _save_artifact(
        db,
        project,
        training_run_id=training_run.id,
        kind="model",
        filename="model.joblib",
        data=output["model_bytes"],
    )
    prediction_artifact = _save_artifact(
        db,
        project,
        training_run_id=training_run.id,
        kind="validation_predictions",
        filename="validation_predictions.csv",
        data=output["prediction_frame"].to_csv(index=False).encode("utf-8"),
    )
    training_run.model_path = model_artifact.path
    training_run.validation_predictions_path = prediction_artifact.path
    training_run.metrics_json = _jsonable(evaluation)
    training_run.classes_json = [str(label) for label in output.get("classes") or []]
    training_run.feature_names_json = [
        item["feature"] for item in evaluation.get("feature_importance", [])
    ]
    training_run.status = "completed"
    for name, value in output["metrics"].items():
        if isinstance(value, (int, float)):
            db.add(
                ModelMetric(
                    training_run_id=training_run.id,
                    project_id=project.id,
                    run_id=training_run.run_id,
                    experiment_id=training_run.experiment_id,
                    split_kind="validation",
                    metric_name=name,
                    metric_value=float(value),
                )
            )
    db.commit()
    return {
        "training_run_id": training_run.id,
        "model_artifact_id": model_artifact.id,
        "validation_predictions_artifact_id": prediction_artifact.id,
        "metrics": output["metrics"],
        "primary_metric": evaluation["primary_metric"],
        "rows": output["rows"],
    }


def start_training(
    db: Session, project: Project, user: User, experiment_id: int
) -> tuple[dict[str, Any], Any]:
    stage = workflow_service.validate_prerequisites(db, project.id, "training")
    experiment = db.get(Experiment, experiment_id)
    if experiment is None or experiment.project_id != project.id:
        raise AppError("Experiment not found.", code="experiment_not_found", status_code=404)
    if experiment.status not in {"configured", "trained", "tuned"}:
        raise AppError(
            "Experiment is not ready to train.",
            code="experiment_not_ready",
            status_code=409,
        )
    if not experiment.feature_config_id or not experiment.split_id:
        raise AppError(
            "Experiment is missing a split or feature configuration.",
            code="experiment_incomplete",
        )
    run = workflow_service.create_run(
        db,
        stage,
        config={
            "experiment_id": experiment.id,
            "algorithm_key": experiment.algorithm_key,
            "hyperparameters": experiment.hyperparameters_json,
            "split_id": experiment.split_id,
            "feature_config_id": experiment.feature_config_id,
        },
        input_dataset_version_id=db.get(
            FeatureConfiguration, experiment.feature_config_id
        ).dataset_version_id,
        seed=experiment.run_id,
    )
    job = job_service.create_job(
        db,
        user_id=user.id,
        job_type="model_training",
        project_id=project.id,
        stage_key="training",
        workflow_run_id=run.id,
    )
    training_run = TrainingRun(
        experiment_id=experiment.id,
        project_id=project.id,
        run_id=run.id,
        job_id=job.id,
        split_id=experiment.split_id,
        feature_config_id=experiment.feature_config_id,
        seed=experiment.run_id,
        status="queued",
    )
    db.add(training_run)
    db.commit()
    db.refresh(training_run)
    job_service.enqueue_job(
        job.id,
        lambda session, job_record, progress: run_training_job(
            session, job_record, progress, training_run.id
        ),
    )
    return {
        "job_id": job.id,
        "training_run_id": training_run.id,
        "experiment_id": experiment.id,
        "status": training_run.status,
    }, training_run


def run_training_job(
    db: Session, job: Any, progress: Any, training_run_id: int
) -> dict[str, Any]:
    training_run = db.get(TrainingRun, training_run_id)
    if training_run is None:
        raise AppError("Training run not found.", code="training_run_not_found")
    training_run.status = "running"
    training_run.started_at = utcnow()
    db.commit()
    experiment = db.get(Experiment, training_run.experiment_id)
    project = db.get(Project, training_run.project_id)
    if experiment is None or project is None:
        raise AppError("Experiment context is missing.", code="experiment_not_found")
    try:
        output = train_experiment(
            db,
            project,
            experiment,
            progress=progress,
            job_id=job.id,
        )
        result = serialize_training_output(db, project, training_run, output)
        experiment.status = "trained"
        experiment.updated_at = utcnow()
        training_run.finished_at = utcnow()
        db.commit()
        progress(92, "Recording evaluation results")
        workflow_run = db.get(WorkflowRun, training_run.run_id)
        if workflow_run is not None:
            workflow_service.finish_run(
                db,
                workflow_run,
                status="completed",
                result=result,
            )
        evaluation_stage = workflow_service.get_stage(db, project.id, "evaluation")
        workflow_service.mark_stage_complete(
            db,
            evaluation_stage,
            config={
                "training_run_id": training_run.id,
                "experiment_id": experiment.id,
                "split": "validation",
            },
            result={
                "training_run_id": training_run.id,
                "metrics": output["metrics"],
                "primary_metric": output["evaluation"]["primary_metric"],
                "figures": list(output["evaluation"]["figures"].keys()),
            },
        )
        return result
    except Exception as exc:
        db.rollback()
        training_run = db.get(TrainingRun, training_run_id)
        if training_run is not None:
            training_run.status = "failed"
            training_run.error = f"{type(exc).__name__}: {exc}"
            db.commit()
        experiment = db.get(Experiment, experiment.id) if experiment else None
        if experiment is not None:
            experiment.status = "failed"
            db.commit()
        raise
