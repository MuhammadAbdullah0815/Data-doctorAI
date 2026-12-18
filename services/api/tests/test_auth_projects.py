from __future__ import annotations

from tests.conftest import create_project


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_register_login_me_logout(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "Alice@Example.com", "password": "password123", "name": "Alice"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["email"] == "alice@example.com"

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["name"] == "Alice"

    logout = client.post("/api/v1/auth/logout")
    assert logout.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "password123"},
    )
    assert login.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 200


def test_duplicate_email_and_bad_password(client):
    payload = {"email": "a@example.com", "password": "password123", "name": "A"}
    assert client.post("/api/v1/auth/register", json=payload).status_code == 200
    assert client.post("/api/v1/auth/register", json=payload).status_code == 409
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "a@example.com", "password": "wrong-password"},
        ).status_code
        == 401
    )


def test_project_workflow_initialized(registered_client):
    project = create_project(registered_client)
    assert project["name"] == "Churn project"
    stages = project["workflow"]["stages"]
    assert len(stages) == 11
    assert stages[0]["key"] == "problem_definition"
    assert stages[0]["status"] == "ready"
    assert stages[1]["key"] == "upload"
    assert stages[2]["status"] == "not_started"

    workflow = registered_client.get(f"/api/v1/projects/{project['id']}/workflow")
    assert workflow.status_code == 200
    assert workflow.json()["total"] == 11


def test_problem_definition_completes_stage(registered_client):
    project = create_project(registered_client)
    response = registered_client.put(
        f"/api/v1/projects/{project['id']}/problem-definition",
        json={
            "goal": "Predict whether a customer will churn",
            "task_type": "classification",
            "target_column": None,
            "business_context": "Reduce churn",
            "constraints": {"interpretability": "high"},
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    stage = next(item for item in data["workflow"]["stages"] if item["key"] == "problem_definition")
    assert stage["status"] == "completed"
    assert data["task_type"] == "classification"


def test_cross_user_project_access_blocked(client):
    client.post(
        "/api/v1/auth/register",
        json={"email": "one@example.com", "password": "password123", "name": "One"},
    )
    project = create_project(client)
    client.post("/api/v1/auth/logout")
    client.post(
        "/api/v1/auth/register",
        json={"email": "two@example.com", "password": "password123", "name": "Two"},
    )
    assert client.get(f"/api/v1/projects/{project['id']}").status_code == 404
    assert client.get(f"/api/v1/projects/{project['id']}/workflow").status_code == 404
    assert client.delete(f"/api/v1/projects/{project['id']}").status_code == 404


def test_project_update_and_delete(registered_client):
    project = create_project(registered_client)
    updated = registered_client.patch(
        f"/api/v1/projects/{project['id']}",
        json={"name": "Renamed", "description": "Updated"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed"
    assert registered_client.delete(f"/api/v1/projects/{project['id']}").status_code == 200
    assert registered_client.get(f"/api/v1/projects/{project['id']}").status_code == 404


def test_password_reset_flow(client):
    client.post(
        "/api/v1/auth/register",
        json={"email": "reset@example.com", "password": "password123", "name": "Reset"},
    )
    client.post("/api/v1/auth/logout")
    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "reset@example.com"})
    assert forgot.status_code == 200
    reset_url = forgot.json()["reset_url"]
    assert reset_url and "token=" in reset_url
    token = reset_url.split("token=", 1)[1]
    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "password": "newpassword123"},
    )
    assert reset.status_code == 200
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@example.com", "password": "newpassword123"},
    )
    assert login.status_code == 200
