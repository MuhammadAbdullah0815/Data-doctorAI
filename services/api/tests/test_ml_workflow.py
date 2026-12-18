from __future__ import annotations

import time
from pathlib import Path

from tests.conftest import create_project

SAMPLE = Path(__file__).resolve().parents[3] / "sample_data" / "customer_churn.csv"


def _wait_for_job(client, job_id: int, timeout: float = 120.0) -> dict:
    deadline = time.time() + timeout
    last = {}
    while time.time() < deadline:
        response = client.get(f"/api/v1/jobs/{job_id}")
        assert response.status_code == 200, response.text
        last = response.json()
        if last["status"] in {"completed", "failed", "cancelled"}:
            logs = client.get(f"/api/v1/jobs/{job_id}/logs")
            if logs.status_code == 200:
                last["logs"] = logs.json().get("logs", "")
            return last
        time.sleep(0.25)
    raise AssertionError(f"Job {job_id} did not finish in time: {last}")


def _setup(client) -> tuple[dict, dict]:
    client.post(
        "/api/v1/auth/register",
        json={"email": "ml@example.com", "password": "password123", "name": "ML"},
    )
    project = create_project(client, "ML project")
    client.put(
        f"/api/v1/projects/{project['id']}/problem-definition",
        json={
            "goal": "Predict customer churn",
            "task_type": "classification",
            "target_column": None,
            "business_context": "Retention",
            "constraints": {},
        },
    )
    with SAMPLE.open("rb") as handle:
        upload = client.post(
            f"/api/v1/projects/{project['id']}/datasets/upload",
            files={"file": ("customer_churn.csv", handle, "text/csv")},
            data={"name": "Customer churn"},
        )
    assert upload.status_code == 200, upload.text
    body = upload.json()
    version_id = body["version"]["id"]
    confirm = client.post(
        f"/api/v1/projects/{project['id']}/datasets/versions/{version_id}/confirm-target",
        json={"target_column": "churn", "positive_label": "Yes"},
    )
    assert confirm.status_code == 200, confirm.text
    return project, body


def test_cleaning_history_undo_and_version_restore(client):
    project, upload = _setup(client)
    project_id = project["id"]
    raw_version_id = upload["version"]["id"]

    eda = client.post(f"/api/v1/projects/{project_id}/eda/complete")
    assert eda.status_code == 200, eda.text
    cleaned = client.post(
        f"/api/v1/projects/{project_id}/cleaning/apply",
        json={
            "dataset_version_id": raw_version_id,
            "operations": [{"type": "drop_duplicates", "column": None, "params": {}}],
            "approved": True,
        },
    )
    assert cleaned.status_code == 200, cleaned.text
    cleaned_version_id = cleaned.json()["version"]["id"]

    history = client.get(f"/api/v1/projects/{project_id}/cleaning/history")
    assert history.status_code == 200, history.text
    history_items = history.json()["items"]
    assert len(history_items) == 1
    first = history_items[0]
    assert first["kind"] == "clean"
    assert first["undoable"] is True
    assert first["input_version"]["id"] == raw_version_id
    assert first["output_version"]["id"] == cleaned_version_id
    assert len(first["operations"]) == 1

    undo = client.post(
        f"/api/v1/projects/{project_id}/cleaning/runs/{first['run_id']}/undo"
    )
    assert undo.status_code == 200, undo.text
    undo_version_id = undo.json()["version"]["id"]
    assert undo_version_id != cleaned_version_id
    latest = client.get(f"/api/v1/projects/{project_id}/datasets/latest")
    assert latest.json()["version"]["id"] == undo_version_id
    assert latest.json()["version"]["parent_version_id"] == raw_version_id

    history = client.get(f"/api/v1/projects/{project_id}/cleaning/history").json()["items"]
    assert len(history) == 2
    assert history[0]["kind"] == "undo"
    assert history[1]["kind"] == "clean"
    assert history[1]["undoable"] is False

    restore = client.post(
        f"/api/v1/projects/{project_id}/cleaning/versions/{cleaned_version_id}/restore"
    )
    assert restore.status_code == 200, restore.text
    restored_version_id = restore.json()["version"]["id"]
    assert restore.json()["result"]["restore_from_version_id"] == cleaned_version_id
    latest = client.get(f"/api/v1/projects/{project_id}/datasets/latest")
    assert latest.json()["version"]["id"] == restored_version_id
    assert latest.json()["version"]["parent_version_id"] == cleaned_version_id

    datasets = client.get(f"/api/v1/projects/{project_id}/datasets").json()
    versions = {item["id"]: item for item in datasets["items"][0]["versions"]}
    assert versions[restored_version_id]["parent_version_id"] == cleaned_version_id
    assert versions[restored_version_id]["created_by_run_id"] is not None

    history = client.get(f"/api/v1/projects/{project_id}/cleaning/history").json()["items"]
    assert len(history) == 3
    assert history[0]["kind"] == "restore"
    assert history[0]["output_version"]["id"] == restored_version_id


def test_full_ml_workflow(client):
    project, upload = _setup(client)
    project_id = project["id"]
    raw_version_id = upload["version"]["id"]

    eda = client.post(f"/api/v1/projects/{project_id}/eda/complete")
    assert eda.status_code == 200, eda.text
    eda_report = client.post(
        f"/api/v1/projects/{project_id}/eda/report",
        params={"dataset_version_id": raw_version_id},
    )
    assert eda_report.status_code == 200, eda_report.text
    eda_reports = eda_report.json()["reports"]
    assert {report["kind"] for report in eda_reports} == {"json", "csv"}
    for report in eda_reports:
        download = client.get(report["download_url"])
        assert download.status_code == 200, download.text
        assert download.content

    suggestions = client.get(
        f"/api/v1/projects/{project_id}/cleaning/suggestions",
        params={"dataset_version_id": raw_version_id},
    )
    assert suggestions.status_code == 200, suggestions.text
    operations = [
        {"type": "fill_missing", "column": "age", "params": {"strategy": "median"}},
        {"type": "drop_duplicates", "column": None, "params": {}},
    ]
    preview = client.post(
        f"/api/v1/projects/{project_id}/cleaning/preview",
        json={"dataset_version_id": raw_version_id, "operations": operations},
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["shape_after"]["rows"] <= 360

    cleaned = client.post(
        f"/api/v1/projects/{project_id}/cleaning/apply",
        json={
            "dataset_version_id": raw_version_id,
            "operations": operations,
            "approved": True,
        },
    )
    assert cleaned.status_code == 200, cleaned.text
    cleaned_version_id = cleaned.json()["version"]["id"]
    assert cleaned_version_id != raw_version_id

    feature_suggestions = client.get(
        f"/api/v1/projects/{project_id}/features/suggestions",
        params={"dataset_version_id": cleaned_version_id},
    )
    assert feature_suggestions.status_code == 200, feature_suggestions.text
    feature_config = feature_suggestions.json()
    assert feature_config["features"]
    date_features = [
        item for item in feature_config["features"] if item["kind"] == "datetime"
    ]
    assert date_features
    feature_config["preprocessing"]["feature_selection"] = {
        "method": "mutual_info",
        "k": 8,
        "variance_threshold": 0.0,
        "estimator": "linear",
    }
    features = client.post(
        f"/api/v1/projects/{project_id}/features",
        json={"dataset_version_id": cleaned_version_id, "config": feature_config},
    )
    assert features.status_code == 200, features.text
    feature_config_id = features.json()["feature_config_id"]

    split = client.post(
        f"/api/v1/projects/{project_id}/splits",
        json={
            "dataset_version_id": cleaned_version_id,
            "method": "stratified",
            "ratios": {"train": 0.7, "validation": 0.15, "test": 0.15},
            "seed": 42,
            "stratify": True,
        },
    )
    assert split.status_code == 200, split.text
    split_body = split.json()
    assert split_body["split"]["counts"]["test"] > 0
    split_id = split_body["split"]["id"]

    catalog = client.get(f"/api/v1/projects/{project_id}/models")
    assert catalog.status_code == 200, catalog.text
    assert catalog.json()["recommended"]

    experiment = client.post(
        f"/api/v1/projects/{project_id}/experiments",
        json={
            "name": "Logistic baseline",
            "algorithm_key": "logistic_regression",
            "hyperparameters": {},
            "feature_config_id": feature_config_id,
            "split_id": split_id,
        },
    )
    assert experiment.status_code == 200, experiment.text
    experiment_id = experiment.json()["experiment"]["id"]
    select = client.post(
        f"/api/v1/projects/{project_id}/experiments/{experiment_id}/select"
    )
    assert select.status_code == 200, select.text

    training = client.post(
        f"/api/v1/projects/{project_id}/experiments/{experiment_id}/train"
    )
    assert training.status_code == 200, training.text
    training_job = _wait_for_job(client, training.json()["job_id"])
    if training_job["status"] != "completed":
        print(training_job.get("logs"))
    assert training_job["status"] == "completed", training_job
    training_run_id = training.json()["training_run_id"]
    detail = client.get(f"/api/v1/projects/{project_id}/training-runs/{training_run_id}")
    assert detail.status_code == 200, detail.text
    detail_body = detail.json()
    assert detail_body["metrics"]
    assert "confusion_matrix" in detail_body["figures"]
    assert detail_body["feature_names"]
    assert len(detail_body["feature_names"]) <= 8
    assert all(
        not name.startswith("numeric__") for name in detail_body["feature_names"]
    )

    tuning = client.post(
        f"/api/v1/projects/{project_id}/experiments/{experiment_id}/tune",
        json={"search_mode": "randomized", "n_iter": 4, "cv_folds": 3},
    )
    assert tuning.status_code == 200, tuning.text
    tuning_job = _wait_for_job(client, tuning.json()["job_id"])
    assert tuning_job["status"] == "completed", tuning_job
    tuning_detail = client.get(
        f"/api/v1/projects/{project_id}/tuning-runs/{tuning.json()['tuning_run_id']}"
    )
    assert tuning_detail.status_code == 200, tuning_detail.text
    assert tuning_detail.json()["tuned_training_run_id"]

    final = client.post(
        f"/api/v1/projects/{project_id}/final-validation",
        json={"experiment_id": experiment_id, "confirm_test_reuse": False},
    )
    assert final.status_code == 200, final.text
    final_job = _wait_for_job(client, final.json()["job_id"])
    assert final_job["status"] == "completed", final_job
    result = final_job["result_json"]
    assert result["test_rows"] > 0
    assert result["metrics"]
    assert result["report_ids"]

    results = client.get(f"/api/v1/projects/{project_id}/results")
    assert results.status_code == 200, results.text
    results_body = results.json()
    assert results_body["final_validation"]["metrics"]
    assert results_body["reports"]

    exports = results_body["exports"]
    assert exports["dataset"]["download_url"]
    for key in {"dataset", "model", "validation_predictions", "test_predictions"}:
        assert exports[key]["download_url"], key
        export_download = client.get(exports[key]["download_url"])
        assert export_download.status_code == 200, (key, export_download.text)
        assert export_download.content, key
    protected_artifact_url = exports["model"]["download_url"]

    report_id = result["report_ids"][0]
    download = client.get(f"/api/v1/projects/{project_id}/reports/{report_id}/download")
    assert download.status_code == 200, download.text
    assert b"metrics" in download.content

    locked = client.post(
        f"/api/v1/projects/{project_id}/final-validation",
        json={"experiment_id": experiment_id, "confirm_test_reuse": False},
    )
    assert locked.status_code == 409, locked.text
    assert locked.json()["error"]["code"] == "test_set_locked"

    client.cookies.clear()
    client.post(
        "/api/v1/auth/register",
        json={"email": "other@example.com", "password": "password123", "name": "Other"},
    )
    denied = client.get(protected_artifact_url)
    assert denied.status_code == 404, denied.text
    assert denied.json()["error"]["code"] == "project_not_found"
