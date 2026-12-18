from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import auth, dashboard, datasets, jobs, ml, projects, workflow
from app.core.config import get_settings
from app.core.db import init_db
from app.core.errors import install_error_handlers
from app.services.jobs import recover_interrupted_jobs

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if settings.job_mode.strip().lower() != "external":
        recover_interrupted_jobs()
    yield


app = FastAPI(
    title="Data Doctor AI API",
    version="0.1.0",
    description="End-to-end data analysis and machine-learning platform API.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "http://127.0.0.1:3000", "http://localhost:8000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    request.state.request_id = request_id

    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        if origin:
            parsed = urlparse(origin)
            allowed_hosts = {"localhost", "127.0.0.1"}
            if parsed.hostname not in allowed_hosts and origin != settings.frontend_origin:
                return JSONResponse(
                    status_code=403,
                    content={
                        "error": {
                            "code": "csrf_origin_rejected",
                            "message": "Request origin is not allowed.",
                            "request_id": request_id,
                        }
                    },
                )

    response = await call_next(request)
    response.headers["x-request-id"] = request_id
    response.headers["x-content-type-options"] = "nosniff"
    response.headers["x-frame-options"] = "DENY"
    response.headers["referrer-policy"] = "same-origin"
    response.headers["permissions-policy"] = "camera=(), microphone=(), geolocation=()"
    return response


install_error_handlers(app)

app.include_router(auth.router, prefix=settings.api_v1_prefix)
app.include_router(dashboard.router, prefix=settings.api_v1_prefix)
app.include_router(projects.router, prefix=settings.api_v1_prefix)
app.include_router(datasets.router, prefix=settings.api_v1_prefix)
app.include_router(ml.router, prefix=settings.api_v1_prefix)
app.include_router(workflow.router, prefix=settings.api_v1_prefix)
app.include_router(jobs.router, prefix=settings.api_v1_prefix)


@app.get("/health")
@app.get(f"{settings.api_v1_prefix}/health")
def health() -> dict:
    return {"status": "ok", "app": settings.app_name, "environment": settings.environment}
