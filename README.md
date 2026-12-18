# Data Doctor AI

End-to-end data analysis and machine-learning workspace. Upload a tabular dataset, explore and clean it, configure features and splits, train and tune models, validate once on a locked test set, and download every generated artifact.

## Stack

- Web: Next.js 15, React 19, TypeScript, Tailwind CSS, TanStack Query, Plotly
- API: FastAPI, SQLAlchemy 2, Pydantic 2, Alembic
- ML: pandas, NumPy, scikit-learn, joblib
- Storage: SQLite and local filesystem for local development; Postgres and shared volumes in Docker Compose
- Jobs: in-process worker pool for local development; dedicated polling worker in Docker Compose

## Repository layout

```text
apps/web                 Next.js application and Dockerfile
services/api             FastAPI application, worker, tests, Alembic migrations, and Dockerfile
sample_data              sample customer churn dataset
storage                  generated datasets, models, predictions, reports
docs                     architecture and implementation status
scripts                  reserved for operational scripts
compose.yaml             Postgres, API, worker, and web deployment stack
```

## Local setup (Windows PowerShell)

Prerequisites: Python 3.12+ and Node.js 20+.

```powershell
Copy-Item .env.example .env

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services\api\requirements-dev.txt

npm install
```

Edit `.env` before real use. At minimum, set a long random `SECRET_KEY`. For local development keep `DEV_MODE=true`, which returns the password-reset URL in the API response instead of sending email.

### Run the API

```powershell
& "C:\Users\Z\Documents\Data Doctor AI\.venv\Scripts\python.exe" -m uvicorn app.main:app --reload --port 8000
```

Run this from `services/api`. The app creates missing tables on startup. To apply the Alembic baseline explicitly:

```powershell
& "C:\Users\Z\Documents\Data Doctor AI\.venv\Scripts\python.exe" -m alembic upgrade head
```

### Run the web app

From the repository root:

```powershell
npm run dev:web
```

Open `http://localhost:3000`. The Next.js rewrite proxies `/api/*` to `http://127.0.0.1:8000` by default. Override with `API_PROXY_TARGET`.

## Docker deployment

The Compose stack runs Postgres, the API, a dedicated job worker, and the Next.js web app.

```powershell
Copy-Item .env.docker.example .env.docker
# Edit .env.docker and set POSTGRES_PASSWORD, SECRET_KEY, and SMTP settings.
docker compose --env-file .env.docker up --build
```

Open `http://localhost:3000` (or the configured `WEB_PORT`). The API applies Alembic migrations on startup. Postgres data and uploaded/generated files are stored in the `postgres_data` and `app_storage` volumes.

The worker uses `JOB_MODE=external`: API instances create pending job records and mark them queued once related training records are committed, while `python -m app.worker` polls and executes them. Configure password-reset email with `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, and the TLS flags in `.env.docker`.

For an internet-facing deployment, put the web service behind a TLS-terminating reverse proxy and keep the API port private. Set `FRONTEND_ORIGIN` to the public HTTPS origin.

## Verification

Backend, from `services/api`:

```powershell
& "C:\Users\Z\Documents\Data Doctor AI\.venv\Scripts\python.exe" -m ruff check app tests
& "C:\Users\Z\Documents\Data Doctor AI\.venv\Scripts\python.exe" -m pytest
```

Frontend, from the repository root:

```powershell
npm run lint:web
npm run typecheck:web
npm run test:web
npm run build:web
```

End-to-end smoke tests start isolated API and web servers, then create an account, project, and dataset upload:

```powershell
npx --workspace apps/web playwright install chromium
npm run test:e2e
```

## Workflow

1. Problem definition
2. Dataset upload
3. Exploratory analysis
4. Cleaning
5. Feature preparation
6. Dataset split
7. Model selection
8. Training
9. Evaluation
10. Tuning
11. Final validation and results

Stages persist configuration, run history, outputs, and dependency status. Dataset uploads show byte-level progress while the API validates and profiles the file. The test split is locked and requires explicit confirmation before reuse.

## Cleaning history

- Every cleaning run records its operations, affected rows, and input/output dataset versions.
- The latest cleaning run can be undone from the cleaning stage.
- Any prior dataset version can be restored explicitly.
- Undo and restore are append-only: they create a new derived version and preserve full lineage.

## Supported exports

- Original and derived dataset versions
- EDA report JSON and column summary CSV
- Trained model artifact (`.joblib`)
- Validation predictions CSV
- Locked-test predictions CSV
- Final validation JSON and metrics CSV
- Project results center at `/projects/{id}/results`

## Feature preparation

- Date components: year, month, day, day of week, quarter, week, weekend flag, hour
- Numeric and categorical imputation, standard/robust scaling, one-hot/ordinal encoding
- Feature selection: variance threshold, SelectKBest, mutual information, RFE, and model-based selection
- All imputers, encoders, scalers, and selectors fit on the training split only

## Supported modeling

- Classification: logistic regression, random forest, gradient boosting, extra trees, decision tree, k-nearest neighbors, baseline
- Regression: ridge, random forest, gradient boosting, extra trees, decision tree, k-nearest neighbors, linear regression, baseline
- Clustering: k-means, DBSCAN
- Anomaly detection: isolation forest, local outlier factor, one-class SVM

## Sample data

Use `sample_data/customer_churn.csv` (360 rows, 10 columns) to exercise the full workflow.

## Current limitations

- Password reset email delivery requires SMTP configuration outside development mode. If delivery fails, the API still returns a generic response and logs the SMTP error without exposing the reset token.
- The local inline job mode is intended for a single API process. Docker Compose uses the external worker, but the worker is a single polling process rather than a multi-host queue such as Celery/Redis.
- SQLite and local storage remain the local-development defaults. Docker Compose provides a single-host Postgres deployment; object storage, high availability, and autoscaling are not included.
- Automatic mode (`auto_mode`) is persisted but not exposed as a guided workflow.
- Feature engineering covers dates, encoding, scaling, and the listed selectors; target encoding, text embeddings, and interaction synthesis are not implemented.
- End-to-end coverage currently focuses on registration, project creation, and dataset upload; deeper workflow browser coverage is still limited.

See `docs/IMPLEMENTATION_STATUS.md` and `docs/ARCHITECTURE.md` for details.
