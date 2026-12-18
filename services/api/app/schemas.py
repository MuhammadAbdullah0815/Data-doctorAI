from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(min_length=1, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=10)
    password: str = Field(min_length=8, max_length=200)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    name: str
    created_at: datetime


class MessageOut(BaseModel):
    message: str


class ResetRequestOut(BaseModel):
    message: str
    reset_url: str | None = None


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    goal: str | None = Field(default=None, max_length=4000)
    task_type: str | None = None
    target_column: str | None = Field(default=None, max_length=200)
    positive_label: str | None = Field(default=None, max_length=120)
    business_context: str | None = Field(default=None, max_length=4000)
    constraints: dict[str, Any] | None = None
    auto_mode: bool | None = None

    @field_validator("task_type")
    @classmethod
    def valid_task_type(cls, value: str | None) -> str | None:
        allowed = {"regression", "classification", "clustering", "anomaly_detection"}
        if value is not None and value not in allowed:
            raise ValueError(f"task_type must be one of {sorted(allowed)}")
        return value


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    description: str
    goal: str
    task_type: str | None
    target_column: str | None
    positive_label: str | None
    business_context: str
    constraints_json: dict
    auto_mode: bool
    created_at: datetime
    updated_at: datetime


class ProblemDefinitionIn(BaseModel):
    goal: str = Field(min_length=1, max_length=4000)
    task_type: str
    target_column: str | None = Field(default=None, max_length=200)
    positive_label: str | None = Field(default=None, max_length=120)
    business_context: str = Field(default="", max_length=4000)
    constraints: dict[str, Any] = Field(default_factory=dict)

    @field_validator("task_type")
    @classmethod
    def valid_task_type(cls, value: str) -> str:
        allowed = {"regression", "classification", "clustering", "anomaly_detection"}
        if value not in allowed:
            raise ValueError(f"task_type must be one of {sorted(allowed)}")
        return value


class Paginated(BaseModel):
    items: list[Any]
    page: int
    page_size: int
    total: int


class DatasetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    name: str
    created_at: datetime


class DatasetVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    dataset_id: int
    project_id: int
    version_number: int
    original_filename: str
    file_size: int
    sha256: str
    row_count: int
    column_count: int
    encoding: str | None
    status: str
    parent_version_id: int | None
    created_by_run_id: int | None
    created_at: datetime


class TargetConfirmIn(BaseModel):
    target_column: str | None = Field(default=None, max_length=200)
    positive_label: str | None = Field(default=None, max_length=120)


class CleaningPreviewIn(BaseModel):
    dataset_version_id: int
    operations: list[dict[str, Any]]


class CleaningApplyIn(BaseModel):
    dataset_version_id: int
    operations: list[dict[str, Any]]
    approved: bool = False


class FeatureConfigIn(BaseModel):
    dataset_version_id: int
    config: dict[str, Any]


class SplitConfigIn(BaseModel):
    dataset_version_id: int
    method: str = "random"
    ratios: dict[str, float] = Field(
        default_factory=lambda: {"train": 0.7, "validation": 0.15, "test": 0.15}
    )
    seed: int = 42
    group_column: str | None = None
    time_column: str | None = None
    stratify: bool = False
    target_column: str | None = None


class ExperimentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    algorithm_key: str
    hyperparameters: dict[str, Any] = Field(default_factory=dict)
    feature_config_id: int | None = None
    split_id: int | None = None


class TuningConfigIn(BaseModel):
    search_mode: str = "randomized"
    n_iter: int = Field(default=10, ge=1, le=50)
    cv_folds: int = Field(default=3, ge=2, le=5)
    time_budget_seconds: int = Field(default=120, ge=10, le=900)
    param_grid: dict[str, list[Any]] | None = None


class FinalValidationIn(BaseModel):
    experiment_id: int
    confirm_test_reuse: bool = False


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int | None
    job_type: str
    stage_key: str | None
    workflow_run_id: int | None
    status: str
    progress: int
    message: str
    result_json: dict
    error: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
