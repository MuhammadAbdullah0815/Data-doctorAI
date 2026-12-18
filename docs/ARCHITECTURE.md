# Architecture

## System context

```text
Browser
  -> Next.js app (apps/web)
       -> /api/* rewrite
            -> FastAPI (services/api)
                 -> SQLAlchemy -> SQLite (local) / Postgres (Compose)
                 -> local filesystem or shared volume
                 -> inline jobs (local) or external worker (Compose)
                 -> scikit-learn / pandas / joblib
```

The frontend uses cookie-authenticated same-origin API calls. Next.js proxies `/api/*` to the FastAPI service, so browser downloads use the same session cookie as normal API requests.

## Backend modules

| Module | Responsibility |
| --- | --- |
| `app/api/v1` | HTTP routes for auth, projects, datasets, ML workflow, dashboard, jobs |
| `app/core` | settings, database engine, errors, security primitives, rate limiting |
| `app/models.py` | SQLAlchemy schema |
| `app/schemas.py` | request/response validation models |
| `app/services` | domain logic and persistence |
| `app/workflow_spec.py` | canonical stage definitions and dependencies |
| `alembic` | schema migrations |

## Frontend modules

| Path | Responsibility |
| --- | --- |
| `app/(auth)` | login, registration, forgot/reset password |
| `app/(app)` | authenticated dashboard, projects, workflow, results, settings |
| `components/workflow/stages` | stage-specific UI |
| `components/charts` | Plotly wrapper |
| `hooks` | TanStack Query hooks |
| `lib/api.ts` | fetch wrapper and error normalization |
| `lib/types.ts` | shared API types |

## Workflow state

Stages are created per project in fixed order:

1. `problem_definition`
2. `upload`
3. `eda`
4. `cleaning`
5. `features`
6. `split`
7. `model_selection`
8. `training`
9. `evaluation`
10. `tuning`
11. `final_validation`

Each stage stores status, configuration, approval metadata, and a pointer to its latest workflow run. Dependencies are persisted in `workflow_dependencies`. Completing an upstream stage marks downstream stages stale when their inputs change. A stage cannot start until its prerequisites are completed.

## Data flow

### Upload and profiling

1. Send the multipart upload from the browser with XHR and display byte-level progress.
2. After the transfer completes, show an indeterminate validating/profiling state.
3. Validate extension, size, encoding, and headers.
4. Store the uploaded file under `storage/users/{user_id}/projects/{project_id}/datasets/{dataset_id}`.
5. Parse with pandas and enforce row/column limits.
6. Build the profile: shape, duplicates, missingness, column statistics, correlations, warnings, target suggestions.
7. Persist `DatasetVersion`, `DatasetColumn` records, and a Parquet copy when available.
8. Complete the `upload` stage and record activity and usage.

### Cleaning

1. Generate suggestions from the profile.
2. Preview operations against the selected version without persisting.
3. Apply approved operations to create a derived version with `parent_version_id`.
4. Preserve raw versions; workflow stages reference the chosen version.
5. Record each applied operation against its cleaning workflow run for history display.
6. Undo the latest cleaning run by creating a new derived version from its input version.
7. Restore any older version by creating a new derived version with lineage to the selected source.
8. Reject undo when a newer cleaning run or dataset version exists; use explicit restore instead.

### Feature preparation and split

1. Feature suggestions exclude the target and identifier-like columns.
2. Date columns expand into selected numeric components such as year, month, day of week, quarter, and weekend flags.
3. Configuration stores feature roles, date components, preprocessing, and feature-selection settings.
4. The preprocessing pipeline applies imputation, scaling, and encoding, then an optional selector (variance, SelectKBest, mutual information, RFE, or model-based).
5. Every learned preprocessing and selection step is fit on the training partition only.
6. Split creation supports random, stratified, group, and time-based methods.
7. The test partition is locked on the split record; reuse requires explicit confirmation.

### Training and validation

1. Training creates a workflow run and a background job.
2. The pipeline is fit only on the training partition.
3. Validation metrics and predictions are generated.
4. Model, validation predictions, and report artifacts are stored and indexed in `model_artifacts`.
5. Final validation evaluates once on the locked test partition and stores test predictions.
6. JSON and CSV reports are stored in `reports`.

## Entity relationship overview

```mermaid
erDiagram
    USER ||--o{ SESSION : has
    USER ||--o{ PASSWORD_RESET_TOKEN : has
    USER ||--o{ PROJECT : owns
    USER ||--o{ ACTIVITY_LOG : creates
    USER ||--o{ USAGE_RECORD : consumes

    PROJECT ||--o{ DATASET : contains
    PROJECT ||--o{ WORKFLOW_STAGE : has
    PROJECT ||--o{ WORKFLOW_RUN : runs
    PROJECT ||--o{ CLEANING_OPERATION : records
    PROJECT ||--o{ FEATURE_CONFIGURATION : configures
    PROJECT ||--o{ DATASET_SPLIT : splits
    PROJECT ||--o{ EXPERIMENT : experiments
    PROJECT ||--o{ TRAINING_RUN : trains
    PROJECT ||--o{ MODEL_METRIC : measures
    PROJECT ||--o{ MODEL_ARTIFACT : stores
    PROJECT ||--o{ TUNING_RUN : tunes
    PROJECT ||--o{ REPORT : reports

    DATASET ||--o{ DATASET_VERSION : versions
    DATASET_VERSION ||--o{ DATASET_COLUMN : columns
    DATASET_VERSION ||--o{ CLEANING_OPERATION : source
    DATASET_VERSION ||--o{ FEATURE_CONFIGURATION : source
    DATASET_VERSION ||--o{ DATASET_SPLIT : source

    WORKFLOW_STAGE ||--o{ WORKFLOW_RUN : executes
    WORKFLOW_STAGE ||--o{ WORKFLOW_DEPENDENCY : depends
    WORKFLOW_RUN ||--o{ REPORT : produces
    WORKFLOW_RUN ||--o{ TRAINING_RUN : owns

    EXPERIMENT ||--o{ TRAINING_RUN : trains
    EXPERIMENT ||--o{ TUNING_RUN : tunes
    TRAINING_RUN ||--o{ MODEL_METRIC : records
    TRAINING_RUN ||--o{ MODEL_ARTIFACT : produces
    DATASET_SPLIT ||--o{ TRAINING_RUN : partitions
```

Key constraints:

- `workflow_stages` is unique per `(project_id, stage_key)`.
- `dataset_versions` is unique per `(dataset_id, version_number)`.
- `dataset_columns` is unique per `(dataset_version_id, name)`.
- Project-scoped reads and downloads verify ownership before returning data.

## Storage layout

```text
storage/
  users/{user_id}/projects/{project_id}/
    datasets/{dataset_id}/
      v{n}-derived.csv
      v{n}-derived.parquet
    artifacts/
      models/{training_run_id}/
        model.joblib
        validation_predictions.csv
        test_predictions.csv
      reports/{run_id}/
        final_report.json
        final_report.csv
      reports/eda-v{version_id}/
        eda_report_v{version_id}.json
        eda_summary_v{version_id}.csv
```

Stored paths are relative to `STORAGE_DIR`. `StorageService.absolute` rejects paths outside the storage root.

## Jobs

`services/api/app/services/jobs.py` supports two modes:

- `JOB_MODE=inline` is the local default. Jobs are submitted to a `ThreadPoolExecutor` sized by `JOB_WORKERS`, and interrupted queued/running jobs are marked failed by the API on startup.
- `JOB_MODE=external` is used by Docker Compose. API requests create jobs in a `pending` state, then mark them `queued` after related training/tuning records commit. `python -m app.worker` polls the queue, resolves handlers for training, tuning, and final validation, and executes each job. The worker marks interrupted running jobs failed on startup and fails stale pending jobs after a grace period. The API skips queue execution and recovery in this mode.

Jobs store status, progress, message, logs, and result JSON. The external worker is a single polling process in the provided Compose stack; a multi-host deployment would need a durable queue such as Celery/Redis while preserving the same job records and API contract.

## Deployment

`compose.yaml` defines four services:

- `db`: Postgres 16 with a persistent `postgres_data` volume.
- `api`: FastAPI image built from `services/api/Dockerfile`; runs `alembic upgrade head` before Uvicorn.
- `worker`: the same API image running `python -m app.worker` with `JOB_MODE=external`.
- `web`: Next.js image built from `apps/web/Dockerfile`; proxies `/api/*` to `http://api:8000`.

The API and worker share the `app_storage` volume for datasets, artifacts, and reports. `.env.docker.example` documents required secrets, Postgres credentials, origin/port settings, and SMTP configuration. The Next.js proxy target is supplied as a Docker build argument so the generated rewrite points at the Compose API service.

## Security model

- Session tokens are random, stored hashed, and sent as HTTP-only cookies.
- Passwords are hashed with Argon2.
- Login attempts are rate-limited.
- Password-reset tokens are single-use and expire.
- Development mode returns reset links directly; production sends them over configured SMTP and keeps responses generic.
- Mutating requests validate the `Origin` header.
- Project and artifact access is scoped to the authenticated owner.
- Storage paths are resolved and checked against the storage root.
- API responses include `nosniff`, frame denial, and restrictive referrer/permissions headers.
- Report and artifact downloads use the same authenticated API session.

## Export endpoints

| Endpoint | Output |
| --- | --- |
| `POST /api/v1/projects/{id}/eda/report` | Generate or refresh EDA JSON/CSV reports |
| `GET /api/v1/projects/{id}/reports/{report_id}/download` | Download a report |
| `GET /api/v1/projects/{id}/artifacts/{artifact_id}/download` | Download a model or predictions artifact |
| `GET /api/v1/projects/{id}/datasets/versions/{version_id}/download` | Download a dataset version |
| `GET /api/v1/projects/{id}/results` | Results center payload with export URLs |

## Cleaning history endpoints

| Endpoint | Behavior |
| --- | --- |
| `GET /api/v1/projects/{id}/cleaning/history` | Completed cleaning runs with operations, input/output versions, and undo eligibility |
| `POST /api/v1/projects/{id}/cleaning/runs/{run_id}/undo` | Restore the latest cleaning run's input as a new derived version |
| `POST /api/v1/projects/{id}/cleaning/versions/{version_id}/restore` | Restore any dataset version as a new derived version |

Undo and restore are append-only. They create a new `DatasetVersion` and completed cleaning
`WorkflowRun`, preserving the full lineage instead of deleting or mutating existing versions.

## Testing

- Backend tests use an isolated SQLite database and storage directory.
- `tests/test_ml_workflow.py` exercises the full workflow including exports and cross-user artifact denial.
- `tests/test_email.py` covers SMTP message construction, production reset delivery, and generic failure responses.
- `tests/test_worker.py` covers external-mode queue handoff and worker failure handling for unsupported jobs.
- Frontend tests use Vitest with jsdom and Testing Library.
- `components/workflow/stages/features-stage.test.tsx` covers date components and feature selection persistence.
- `components/workflow/stages/cleaning-stage.test.tsx` covers cleaning history undo and version restore actions.
- `components/workflow/stages/upload-stage.test.tsx` covers byte-level upload progress feedback.
- Playwright runs against isolated API and web servers on ports 8010 and 3100 with an E2E SQLite database and storage directory.
- `e2e/smoke.spec.ts` covers registration, project creation, and dataset upload.
