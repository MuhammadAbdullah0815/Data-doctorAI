from __future__ import annotations

from app.core.config import get_settings
from app.core.db import SessionLocal
from app.models import Job
from app.services import jobs


def test_external_mode_leaves_jobs_for_worker(registered_client, monkeypatch):
    me = registered_client.get("/api/v1/auth/me").json()
    monkeypatch.setattr(get_settings(), "job_mode", "external")
    executed: list[int] = []
    with SessionLocal() as db:
        job = jobs.create_job(
            db,
            user_id=me["id"],
            job_type="unsupported_test_job",
            stage_key="testing",
        )
        job_id = job.id
        assert job.status == "pending"
    jobs.enqueue_job(job_id, lambda session, job_record, progress: executed.append(job_id))
    assert executed == []
    with SessionLocal() as db:
        assert db.get(Job, job_id).status == "queued"

    assert jobs.process_next_queued_job() is True

    with SessionLocal() as db:
        job = db.get(Job, job_id)
        assert job is not None
        assert job.status == "failed"
        assert job.error is not None
        assert "No worker handler" in job.error
