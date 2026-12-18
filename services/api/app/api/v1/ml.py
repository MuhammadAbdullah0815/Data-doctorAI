from __future__ import annotations

from fastapi import APIRouter, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.deps import CurrentUser, DbDependency, get_owned_project
from app.models import DatasetSplit, FeatureConfiguration, Project, WorkflowRun
from app.schemas import (
    CleaningApplyIn,
    CleaningPreviewIn,
    ExperimentCreate,
    FeatureConfigIn,
    FinalValidationIn,
    SplitConfigIn,
    TuningConfigIn,
)
from app.services import cleaning as cleaning_service
from app.services import datasets as dataset_service
from app.services import experiments as experiment_service
from app.services import features as feature_service
from app.services import final_validation as final_service
from app.services import modeling
from app.services import results as result_service
from app.services import splits as split_service
from app.services import tuning as tuning_service
from app.services import workflow as workflow_service
from app.services.storage import storage

router = APIRouter(prefix="/projects/{project_id}", tags=["ml-workflow"])


def _workflow(db: Session, project: Project) -> dict:
    return workflow_service.workflow_summary(db, project)


@router.post("/eda/complete")
def complete_eda(
    project_id: int,
    user: CurrentUser,
    db: DbDependency,
    dataset_version_id: int | None = Query(default=None),
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    stage = workflow_service.validate_prerequisites(db, project.id, "eda")
    version = (
        dataset_service.get_version(db, project.id, dataset_version_id)
        if dataset_version_id
        else dataset_service.latest_version(db, project.id)
    )
    if version is None:
        version_id = None
    else:
        version_id = version.id
    run = workflow_service.mark_stage_complete(
        db,
        stage,
        config={"dataset_version_id": version_id},
        result={"dataset_version_id": version_id, "reviewed": True},
        input_dataset_version_id=version_id,
    )
    return {
        "message": "Exploratory analysis marked as reviewed.",
        "run_id": run.id,
        "workflow": _workflow(db, project),
    }


@router.post("/eda/report")
def generate_eda_report(
    project_id: int,
    user: CurrentUser,
    db: DbDependency,
    dataset_version_id: int | None = Query(default=None),
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    return dataset_service.generate_eda_report(
        db, project, user, dataset_version_id
    )


@router.get("/cleaning/suggestions")
def cleaning_suggestions(
    project_id: int,
    user: CurrentUser,
    db: DbDependency,
    dataset_version_id: int | None = Query(default=None),
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    if dataset_version_id is None:
        version = dataset_service.latest_version(db, project.id)
        if version is None:
            return {"dataset_version_id": None, "suggestions": []}
        dataset_version_id = version.id
    return cleaning_service.suggested_operations(db, project, dataset_version_id)


@router.get("/cleaning/history")
def cleaning_history(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    project = get_owned_project(db, project_id, user.id)
    return cleaning_service.cleaning_history(db, project)


@router.post("/cleaning/runs/{run_id}/undo")
def undo_cleaning_run(
    project_id: int, run_id: int, user: CurrentUser, db: DbDependency
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    run = db.get(WorkflowRun, run_id)
    if run is None or run.project_id != project.id or run.stage_key != "cleaning":
        raise AppError("Cleaning run not found.", code="cleaning_run_not_found", status_code=404)
    if run.input_dataset_version_id is None:
        raise AppError(
            "This cleaning run has no source version to restore.",
            code="missing_source_version",
            status_code=409,
        )
    version, profile, result = cleaning_service.restore_version(
        db,
        project,
        user,
        run.input_dataset_version_id,
        undo_run_id=run.id,
    )
    return {
        "message": "Cleaning run undone with a new dataset version.",
        "version": {
            "id": version.id,
            "version_number": version.version_number,
            "original_filename": version.original_filename,
            "row_count": version.row_count,
            "column_count": version.column_count,
        },
        "profile": profile,
        "result": result,
        "workflow": _workflow(db, project),
    }


@router.post("/cleaning/versions/{version_id}/restore")
def restore_cleaning_version(
    project_id: int, version_id: int, user: CurrentUser, db: DbDependency
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    version, profile, result = cleaning_service.restore_version(
        db, project, user, version_id
    )
    return {
        "message": "Dataset version restored with a new derived version.",
        "version": {
            "id": version.id,
            "version_number": version.version_number,
            "original_filename": version.original_filename,
            "row_count": version.row_count,
            "column_count": version.column_count,
        },
        "profile": profile,
        "result": result,
        "workflow": _workflow(db, project),
    }


@router.post("/cleaning/preview")
def cleaning_preview(
    project_id: int,
    payload: CleaningPreviewIn,
    user: CurrentUser,
    db: DbDependency,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    return cleaning_service.preview_cleaning(
        db, project, payload.dataset_version_id, payload.operations
    )


@router.post("/cleaning/apply")
def cleaning_apply(
    project_id: int,
    payload: CleaningApplyIn,
    user: CurrentUser,
    db: DbDependency,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    version, profile, result = cleaning_service.apply_cleaning(
        db,
        project,
        user,
        payload.dataset_version_id,
        payload.operations,
        approved=payload.approved,
    )
    return {
        "message": "Cleaned dataset version created.",
        "version": {
            "id": version.id,
            "version_number": version.version_number,
            "original_filename": version.original_filename,
            "row_count": version.row_count,
            "column_count": version.column_count,
        },
        "profile": profile,
        "result": result,
        "workflow": _workflow(db, project),
    }


@router.get("/features/suggestions")
def feature_suggestions(
    project_id: int,
    user: CurrentUser,
    db: DbDependency,
    dataset_version_id: int | None = Query(default=None),
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    return feature_service.suggest_features(db, project, dataset_version_id)


@router.post("/features")
def create_features(
    project_id: int,
    payload: FeatureConfigIn,
    user: CurrentUser,
    db: DbDependency,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    record = feature_service.create_feature_config(
        db, project, user, payload.dataset_version_id, payload.config
    )
    return {
        "message": "Feature configuration saved.",
        "feature_config_id": record.id,
        "config": record.config_json,
        "workflow": _workflow(db, project),
    }


@router.get("/features/latest")
def latest_features(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    record = db.query(FeatureConfiguration).filter(
        FeatureConfiguration.project_id == project_id
    ).order_by(FeatureConfiguration.id.desc()).first()
    if record is None:
        return {"feature_config": None}
    return {
        "feature_config": {
            "id": record.id,
            "dataset_version_id": record.dataset_version_id,
            "config": record.config_json,
            "created_at": record.created_at.isoformat(),
        }
    }


@router.post("/splits")
def create_split(
    project_id: int, payload: SplitConfigIn, user: CurrentUser, db: DbDependency
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    record, result = split_service.create_split(
        db,
        project,
        user,
        dataset_version_id=payload.dataset_version_id,
        method=payload.method,
        ratios=payload.ratios,
        seed=payload.seed,
        group_column=payload.group_column,
        time_column=payload.time_column,
        stratify=payload.stratify,
        target_column=payload.target_column,
    )
    return {
        "message": "Dataset split created and test set locked.",
        "split": split_service.split_summary(record),
        "result": result,
        "workflow": _workflow(db, project),
    }


@router.get("/splits/latest")
def latest_split(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    split = db.query(DatasetSplit).filter(
        DatasetSplit.project_id == project_id
    ).order_by(DatasetSplit.id.desc()).first()
    if split is None:
        return {"split": None}
    return {"split": split_service.split_summary(split)}


@router.get("/models")
def model_catalog(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    project = get_owned_project(db, project_id, user.id)
    if not project.task_type:
        return {"task_type": None, "catalog": [], "recommended": []}
    version = dataset_service.latest_version(db, project.id)
    row_count = version.row_count if version else 0
    class_count = None
    if version and project.target_column:
        for column in (version.profile_json or {}).get("columns", []):
            if column["name"] == project.target_column:
                class_count = int(column.get("stats", {}).get("unique", 0) or 0)
                break
    catalog = modeling.recommendations(project.task_type, row_count, class_count)
    return {
        "task_type": project.task_type,
        "target_column": project.target_column,
        "row_count": row_count,
        "class_count": class_count,
        "catalog": catalog,
        "recommended": catalog[:3],
    }


@router.post("/experiments")
def create_experiment(
    project_id: int,
    payload: ExperimentCreate,
    user: CurrentUser,
    db: DbDependency,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    experiment = experiment_service.create_experiment(
        db,
        project,
        user,
        name=payload.name,
        algorithm_key=payload.algorithm_key,
        hyperparameters=payload.hyperparameters,
        feature_config_id=payload.feature_config_id,
        split_id=payload.split_id,
    )
    return {
        "message": "Experiment configured.",
        "experiment": {
            "id": experiment.id,
            "name": experiment.name,
            "algorithm_key": experiment.algorithm_key,
            "hyperparameters": experiment.hyperparameters_json,
            "status": experiment.status,
        },
        "workflow": _workflow(db, project),
    }


@router.get("/experiments")
def list_experiments(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    return {"items": experiment_service.list_experiments(db, project_id)}


@router.post("/experiments/{experiment_id}/select")
def select_experiment(
    project_id: int, experiment_id: int, user: CurrentUser, db: DbDependency
) -> dict:
    get_owned_project(db, project_id, user.id)
    experiment = experiment_service.select_experiment(db, project_id, experiment_id)
    return {
        "message": "Experiment selected.",
        "experiment_id": experiment.id,
        "is_selected": experiment.is_selected,
    }


@router.post("/experiments/{experiment_id}/train")
def train_experiment(
    project_id: int, experiment_id: int, user: CurrentUser, db: DbDependency
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    result, _ = modeling.start_training(db, project, user, experiment_id)
    return {**result, "message": "Training job queued."}


@router.post("/experiments/{experiment_id}/tune")
def tune_experiment(
    project_id: int,
    experiment_id: int,
    payload: TuningConfigIn,
    user: CurrentUser,
    db: DbDependency,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    result = tuning_service.start_tuning(
        db,
        project,
        user,
        experiment_id,
        search_mode=payload.search_mode,
        n_iter=payload.n_iter,
        cv_folds=payload.cv_folds,
        time_budget_seconds=payload.time_budget_seconds,
        param_grid=payload.param_grid,
    )
    return {**result, "message": "Tuning job queued."}


@router.get("/training-runs")
def list_training_runs(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    return {"items": result_service.list_training_runs(db, project_id)}


@router.get("/training-runs/{training_run_id}")
def training_run_detail(
    project_id: int, training_run_id: int, user: CurrentUser, db: DbDependency
) -> dict:
    get_owned_project(db, project_id, user.id)
    return result_service.training_run_detail(db, project_id, training_run_id)


@router.get("/tuning-runs/{tuning_run_id}")
def tuning_run_detail(
    project_id: int, tuning_run_id: int, user: CurrentUser, db: DbDependency
) -> dict:
    get_owned_project(db, project_id, user.id)
    return result_service.tuning_run_detail(db, project_id, tuning_run_id)


@router.post("/final-validation")
def final_validation(
    project_id: int,
    payload: FinalValidationIn,
    user: CurrentUser,
    db: DbDependency,
) -> dict:
    project = get_owned_project(db, project_id, user.id)
    result = final_service.start_final_validation(
        db,
        project,
        user,
        experiment_id=payload.experiment_id,
        confirm_test_reuse=payload.confirm_test_reuse,
    )
    return {**result, "message": "Final validation job queued."}


@router.get("/reports")
def list_reports(project_id: int, user: CurrentUser, db: DbDependency) -> dict:
    get_owned_project(db, project_id, user.id)
    return {"items": result_service.list_reports(db, project_id)}


@router.get("/reports/{report_id}/download")
def download_report(
    project_id: int, report_id: int, user: CurrentUser, db: DbDependency
):
    get_owned_project(db, project_id, user.id)
    report = result_service.get_report(db, project_id, report_id)
    path = storage.absolute(report.path)
    media_type = "application/json" if report.kind == "json" else "text/csv"
    return FileResponse(path, filename=report.path.rsplit("/", 1)[-1], media_type=media_type)


@router.get("/artifacts/{artifact_id}/download")
def download_artifact(
    project_id: int, artifact_id: int, user: CurrentUser, db: DbDependency
):
    get_owned_project(db, project_id, user.id)
    artifact = result_service.get_artifact(db, project_id, artifact_id)
    media_type = {
        "csv": "text/csv",
        "json": "application/json",
    }.get(artifact.kind, "application/octet-stream")
    return FileResponse(
        storage.absolute(artifact.path),
        filename=artifact.filename,
        media_type=media_type,
    )
