from __future__ import annotations

from pathlib import Path

from tests.conftest import create_project

SAMPLE = Path(__file__).resolve().parents[3] / "sample_data" / "customer_churn.csv"


def _setup(client):
    client.post(
        "/api/v1/auth/register",
        json={"email": "data@example.com", "password": "password123", "name": "Data"},
    )
    project = create_project(client, "Dataset project")
    client.put(
        f"/api/v1/projects/{project['id']}/problem-definition",
        json={
            "goal": "Predict churn",
            "task_type": "classification",
            "target_column": None,
            "business_context": "Retention",
            "constraints": {},
        },
    )
    return project


def _upload(client, project_id, dataset_id=None):
    data = {"name": "Customer churn"} if dataset_id is None else {"dataset_id": str(dataset_id)}
    with SAMPLE.open("rb") as handle:
        return client.post(
            f"/api/v1/projects/{project_id}/datasets/upload",
            files={"file": ("customer_churn.csv", handle, "text/csv")},
            data=data,
        )


def test_upload_profile_and_preview(client):
    project = _setup(client)
    response = _upload(client, project["id"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["version"]["row_count"] == 360
    assert body["version"]["column_count"] == 10
    assert body["profile"]["shape"]["rows"] == 360
    assert any(item["name"] == "churn" for item in body["profile"]["columns"])
    assert body["profile"]["target_suggestions"]
    upload_stage = next(stage for stage in body["workflow"]["stages"] if stage["key"] == "upload")
    assert upload_stage["status"] == "completed"

    version_id = body["version"]["id"]
    preview = client.get(
        f"/api/v1/projects/{project['id']}/datasets/versions/{version_id}/preview",
        params={"page": 2, "page_size": 10},
    )
    assert preview.status_code == 200
    assert preview.json()["total"] == 360
    assert len(preview.json()["rows"]) == 10
    assert preview.json()["page"] == 2

    searched = client.get(
        f"/api/v1/projects/{project['id']}/datasets/versions/{version_id}/preview",
        params={"search": "Month-to-month", "page_size": 5},
    )
    assert searched.status_code == 200
    assert searched.json()["total"] > 0


def test_confirm_target_unlocks_eda(client):
    project = _setup(client)
    body = _upload(client, project["id"]).json()
    version_id = body["version"]["id"]
    confirm = client.post(
        f"/api/v1/projects/{project['id']}/datasets/versions/{version_id}/confirm-target",
        json={"target_column": "churn", "positive_label": "Yes"},
    )
    assert confirm.status_code == 200, confirm.text
    workflow = confirm.json()["workflow"]
    stages = {stage["key"]: stage for stage in workflow["stages"]}
    assert stages["problem_definition"]["status"] == "completed"
    assert stages["problem_definition"]["config"]["target_column"] == "churn"
    assert stages["eda"]["status"] == "ready"

    invalid = client.post(
        f"/api/v1/projects/{project['id']}/datasets/versions/{version_id}/confirm-target",
        json={"target_column": "does_not_exist"},
    )
    assert invalid.status_code == 400


def test_versioning_and_cross_user_isolation(client):
    project = _setup(client)
    first = _upload(client, project["id"]).json()
    dataset_id = first["dataset"]["id"]
    second = _upload(client, project["id"], dataset_id)
    assert second.status_code == 200, second.text
    assert second.json()["version"]["version_number"] == 2

    version_id = second.json()["version"]["id"]
    client.post("/api/v1/auth/logout")
    client.post(
        "/api/v1/auth/register",
        json={"email": "other@example.com", "password": "password123", "name": "Other"},
    )
    assert (
        client.get(
            f"/api/v1/projects/{project['id']}/datasets/versions/{version_id}/profile"
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/projects/{project['id']}/datasets/versions/{version_id}/download"
        ).status_code
        == 404
    )


def test_reject_invalid_upload(client):
    project = _setup(client)
    response = client.post(
        f"/api/v1/projects/{project['id']}/datasets/upload",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert response.status_code == 415

    response = client.post(
        f"/api/v1/projects/{project['id']}/datasets/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert response.status_code == 400

    response = client.post(
        f"/api/v1/projects/{project['id']}/datasets/upload",
        files={"file": ("bad.csv", b"a,a\n1,2\n3,4\n", "text/csv")},
    )
    assert response.status_code in {400, 422}
