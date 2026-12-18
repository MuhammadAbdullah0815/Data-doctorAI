from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest

TEST_ROOT = Path(tempfile.mkdtemp(prefix="data-doctor-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(TEST_ROOT / 'test.db').as_posix()}"
os.environ["STORAGE_DIR"] = str(TEST_ROOT / "storage")
os.environ["ENVIRONMENT"] = "test"
os.environ["DEV_MODE"] = "true"
os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough-for-tests"

from fastapi.testclient import TestClient  # noqa: E402

from app.core import rate_limit  # noqa: E402
from app.core.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    rate_limit._buckets.clear()
    yield
    rate_limit._buckets.clear()


@pytest.fixture()
def client():
    with engine.begin() as connection:
        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        Base.metadata.drop_all(bind=connection)
        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def registered_client(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "password": "password123", "name": "Alice"},
    )
    assert response.status_code == 200, response.text
    return client


def register(client: TestClient, email: str = "alice@example.com", name: str = "Alice"):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password123", "name": name},
    )
    assert response.status_code == 200, response.text
    return response.json()


def create_project(client: TestClient, name: str = "Churn project") -> dict:
    response = client.post("/api/v1/projects", json={"name": name, "description": "Test project"})
    assert response.status_code == 201, response.text
    return response.json()
