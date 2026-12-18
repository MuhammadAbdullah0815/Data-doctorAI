from __future__ import annotations

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)

from app.core.db import Base
from app.core.time import utcnow


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    email = Column(String(320), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    name = Column(String(120), nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class Session(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)
    revoked_at = Column(DateTime, nullable=True)
    user_agent = Column(String(500), nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = Column(String(200), nullable=False)
    description = Column(Text, nullable=False, default="")
    goal = Column(Text, nullable=False, default="")
    task_type = Column(String(40), nullable=True)
    target_column = Column(String(200), nullable=True)
    positive_label = Column(String(120), nullable=True)
    business_context = Column(Text, nullable=False, default="")
    constraints_json = Column(JSON, nullable=False, default=dict)
    auto_mode = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class Dataset(Base):
    __tablename__ = "datasets"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = Column(String(200), nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class DatasetVersion(Base):
    __tablename__ = "dataset_versions"
    __table_args__ = (UniqueConstraint("dataset_id", "version_number", name="uq_dataset_version"),)

    id = Column(Integer, primary_key=True)
    dataset_id = Column(
        Integer, ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    version_number = Column(Integer, nullable=False)
    original_filename = Column(String(500), nullable=False)
    storage_path = Column(String(1000), nullable=False)
    parquet_path = Column(String(1000), nullable=True)
    file_size = Column(Integer, nullable=False, default=0)
    sha256 = Column(String(64), nullable=False, index=True)
    row_count = Column(Integer, nullable=False, default=0)
    column_count = Column(Integer, nullable=False, default=0)
    encoding = Column(String(40), nullable=True)
    status = Column(String(30), nullable=False, default="ready")
    parent_version_id = Column(Integer, ForeignKey("dataset_versions.id"), nullable=True)
    created_by_run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=True)
    profile_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class DatasetColumn(Base):
    __tablename__ = "dataset_columns"
    __table_args__ = (UniqueConstraint("dataset_version_id", "name", name="uq_dataset_column"),)

    id = Column(Integer, primary_key=True)
    dataset_version_id = Column(
        Integer, ForeignKey("dataset_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = Column(String(300), nullable=False)
    ordinal = Column(Integer, nullable=False)
    dtype = Column(String(60), nullable=False)
    semantic_type = Column(String(30), nullable=False)
    nullable = Column(Boolean, nullable=False, default=True)
    missing_count = Column(Integer, nullable=False, default=0)
    unique_count = Column(Integer, nullable=False, default=0)
    stats_json = Column(JSON, nullable=False, default=dict)


class WorkflowStage(Base):
    __tablename__ = "workflow_stages"
    __table_args__ = (UniqueConstraint("project_id", "stage_key", name="uq_project_stage"),)

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stage_key = Column(String(60), nullable=False)
    position = Column(Integer, nullable=False)
    status = Column(String(30), nullable=False, default="not_started")
    config_json = Column(JSON, nullable=False, default=dict)
    config_hash = Column(String(64), nullable=True)
    latest_run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    approved_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class WorkflowDependency(Base):
    __tablename__ = "workflow_dependencies"
    __table_args__ = (
        UniqueConstraint("stage_id", "depends_on_stage_id", name="uq_stage_dependency"),
    )

    id = Column(Integer, primary_key=True)
    stage_id = Column(
        Integer, ForeignKey("workflow_stages.id", ondelete="CASCADE"), nullable=False, index=True
    )
    depends_on_stage_id = Column(
        Integer, ForeignKey("workflow_stages.id", ondelete="CASCADE"), nullable=False
    )


class WorkflowRun(Base):
    __tablename__ = "workflow_runs"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stage_id = Column(
        Integer, ForeignKey("workflow_stages.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stage_key = Column(String(60), nullable=False)
    run_number = Column(Integer, nullable=False)
    status = Column(String(30), nullable=False, default="running")
    input_dataset_version_id = Column(Integer, ForeignKey("dataset_versions.id"), nullable=True)
    output_dataset_version_id = Column(Integer, ForeignKey("dataset_versions.id"), nullable=True)
    config_json = Column(JSON, nullable=False, default=dict)
    config_hash = Column(String(64), nullable=True)
    seed = Column(Integer, nullable=True)
    job_id = Column(Integer, nullable=True)
    logs = Column(Text, nullable=False, default="")
    error = Column(Text, nullable=True)
    result_json = Column(JSON, nullable=False, default=dict)
    started_at = Column(DateTime, default=utcnow, nullable=False)
    finished_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class Job(Base):
    __tablename__ = "jobs"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    job_type = Column(String(60), nullable=False, index=True)
    stage_key = Column(String(60), nullable=True)
    workflow_run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=True)
    status = Column(String(30), nullable=False, default="queued", index=True)
    progress = Column(Integer, nullable=False, default=0)
    message = Column(String(500), nullable=False, default="Queued")
    logs = Column(Text, nullable=False, default="")
    result_json = Column(JSON, nullable=False, default=dict)
    error = Column(Text, nullable=True)
    cancel_requested = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow, nullable=False, index=True)
    started_at = Column(DateTime, nullable=True)
    finished_at = Column(DateTime, nullable=True)


class CleaningOperation(Base):
    __tablename__ = "cleaning_operations"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    run_id = Column(Integer, ForeignKey("workflow_runs.id", ondelete="CASCADE"), nullable=False)
    dataset_version_id = Column(Integer, ForeignKey("dataset_versions.id"), nullable=False)
    operation_type = Column(String(60), nullable=False)
    column_name = Column(String(300), nullable=True)
    params_json = Column(JSON, nullable=False, default=dict)
    rows_affected = Column(Integer, nullable=False, default=0)
    sequence = Column(Integer, nullable=False, default=0)
    approved = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class FeatureConfiguration(Base):
    __tablename__ = "feature_configurations"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    run_id = Column(Integer, ForeignKey("workflow_runs.id", ondelete="CASCADE"), nullable=False)
    dataset_version_id = Column(Integer, ForeignKey("dataset_versions.id"), nullable=False)
    config_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class DatasetSplit(Base):
    __tablename__ = "dataset_splits"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    run_id = Column(Integer, ForeignKey("workflow_runs.id", ondelete="CASCADE"), nullable=False)
    dataset_version_id = Column(Integer, ForeignKey("dataset_versions.id"), nullable=False)
    method = Column(String(40), nullable=False)
    ratios_json = Column(JSON, nullable=False, default=dict)
    seed = Column(Integer, nullable=False)
    train_count = Column(Integer, nullable=False, default=0)
    val_count = Column(Integer, nullable=False, default=0)
    test_count = Column(Integer, nullable=False, default=0)
    split_path = Column(String(1000), nullable=False)
    class_distribution_json = Column(JSON, nullable=False, default=dict)
    test_used_at = Column(DateTime, nullable=True)
    test_used_by_run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class Experiment(Base):
    __tablename__ = "experiments"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=False)
    name = Column(String(200), nullable=False)
    task_type = Column(String(40), nullable=False)
    algorithm_key = Column(String(60), nullable=False)
    hyperparameters_json = Column(JSON, nullable=False, default=dict)
    feature_config_id = Column(Integer, ForeignKey("feature_configurations.id"), nullable=True)
    split_id = Column(Integer, ForeignKey("dataset_splits.id"), nullable=True)
    status = Column(String(30), nullable=False, default="configured")
    is_selected = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class TrainingRun(Base):
    __tablename__ = "training_runs"

    id = Column(Integer, primary_key=True)
    experiment_id = Column(
        Integer, ForeignKey("experiments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=False)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    split_id = Column(Integer, ForeignKey("dataset_splits.id"), nullable=False)
    feature_config_id = Column(Integer, ForeignKey("feature_configurations.id"), nullable=True)
    seed = Column(Integer, nullable=False)
    status = Column(String(30), nullable=False, default="queued")
    validation_predictions_path = Column(String(1000), nullable=True)
    test_predictions_path = Column(String(1000), nullable=True)
    metrics_json = Column(JSON, nullable=False, default=dict)
    model_path = Column(String(1000), nullable=True)
    classes_json = Column(JSON, nullable=False, default=list)
    feature_names_json = Column(JSON, nullable=False, default=list)
    error = Column(Text, nullable=True)
    started_at = Column(DateTime, nullable=True)
    finished_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class ModelMetric(Base):
    __tablename__ = "model_metrics"

    id = Column(Integer, primary_key=True)
    training_run_id = Column(
        Integer, ForeignKey("training_runs.id", ondelete="CASCADE"), nullable=True, index=True
    )
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=True)
    experiment_id = Column(Integer, ForeignKey("experiments.id"), nullable=True)
    split_kind = Column(String(30), nullable=False)
    metric_name = Column(String(80), nullable=False)
    metric_value = Column(Float, nullable=False)
    params_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class ModelArtifact(Base):
    __tablename__ = "model_artifacts"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    training_run_id = Column(
        Integer, ForeignKey("training_runs.id", ondelete="CASCADE"), nullable=True, index=True
    )
    kind = Column(String(40), nullable=False)
    filename = Column(String(300), nullable=False)
    path = Column(String(1000), nullable=False)
    size = Column(Integer, nullable=False, default=0)
    sha256 = Column(String(64), nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class TuningRun(Base):
    __tablename__ = "tuning_runs"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    experiment_id = Column(
        Integer, ForeignKey("experiments.id", ondelete="CASCADE"), nullable=False
    )
    run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=False)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    search_config_json = Column(JSON, nullable=False, default=dict)
    best_params_json = Column(JSON, nullable=False, default=dict)
    best_score = Column(Float, nullable=True)
    trials_json = Column(JSON, nullable=False, default=list)
    status = Column(String(30), nullable=False, default="queued")
    error = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    finished_at = Column(DateTime, nullable=True)


class Report(Base):
    __tablename__ = "reports"

    id = Column(Integer, primary_key=True)
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stage_key = Column(String(60), nullable=False)
    run_id = Column(Integer, ForeignKey("workflow_runs.id"), nullable=True)
    kind = Column(String(40), nullable=False)
    title = Column(String(300), nullable=False)
    path = Column(String(1000), nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True
    )
    action = Column(String(100), nullable=False)
    detail_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=utcnow, nullable=False, index=True)


class UsageRecord(Base):
    __tablename__ = "usage_records"

    id = Column(Integer, primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id = Column(
        Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True
    )
    kind = Column(String(60), nullable=False)
    quantity = Column(Float, nullable=False, default=0)
    detail_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=utcnow, nullable=False, index=True)


Index("ix_workflow_runs_stage_status", WorkflowRun.stage_id, WorkflowRun.status)
Index("ix_experiments_project_status", Experiment.project_id, Experiment.status)
