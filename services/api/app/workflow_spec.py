from __future__ import annotations

STAGE_DEFINITIONS: list[dict] = [
    {
        "key": "problem_definition",
        "title": "Problem definition",
        "position": 1,
        "description": "Define the goal, task type, target, constraints, and business context.",
        "depends_on": [],
    },
    {
        "key": "upload",
        "title": "Data upload",
        "position": 2,
        "description": "Upload and validate a CSV or Excel dataset, then confirm the target.",
        "depends_on": [],
    },
    {
        "key": "eda",
        "title": "Exploratory analysis",
        "position": 3,
        "description": "Understand distributions, missingness, correlations, and quality warnings.",
        "depends_on": ["upload", "problem_definition"],
    },
    {
        "key": "cleaning",
        "title": "Cleaning",
        "position": 4,
        "description": "Review issues, approve safe transformations, and create a cleaned version.",
        "depends_on": ["eda"],
    },
    {
        "key": "features",
        "title": "Feature preparation",
        "position": 5,
        "description": "Choose encodings, scaling, feature transforms, and selection plans.",
        "depends_on": ["cleaning"],
    },
    {
        "key": "split",
        "title": "Dataset split",
        "position": 6,
        "description": "Create reproducible train, validation, and locked test partitions.",
        "depends_on": ["features"],
    },
    {
        "key": "model_selection",
        "title": "Model selection",
        "position": 7,
        "description": "Choose a supported algorithm and configure an experiment.",
        "depends_on": ["split", "problem_definition"],
    },
    {
        "key": "training",
        "title": "Model training",
        "position": 8,
        "description": "Train a leakage-safe pipeline on the training split.",
        "depends_on": ["model_selection"],
    },
    {
        "key": "evaluation",
        "title": "Evaluation",
        "position": 9,
        "description": "Review validation metrics, plots, and error analysis.",
        "depends_on": ["training"],
    },
    {
        "key": "tuning",
        "title": "Hyperparameter tuning",
        "position": 10,
        "description": "Search validation-safe parameter combinations within a compute budget.",
        "depends_on": ["evaluation"],
    },
    {
        "key": "final_validation",
        "title": "Final validation",
        "position": 11,
        "description": (
            "Evaluate the selected model once on the locked test set and export results."
        ),
        "depends_on": ["tuning"],
    },
]

STAGE_BY_KEY = {s["key"]: s for s in STAGE_DEFINITIONS}
STAGE_KEYS = [s["key"] for s in STAGE_DEFINITIONS]

STATUS_NOT_STARTED = "not_started"
STATUS_READY = "ready"
STATUS_IN_PROGRESS = "in_progress"
STATUS_NEEDS_REVIEW = "needs_review"
STATUS_COMPLETED = "completed"
STATUS_FAILED = "failed"
STATUS_STALE = "stale"
STATUS_UNAVAILABLE = "unavailable"

ACTIVE_STATUSES = {
    STATUS_COMPLETED,
    STATUS_NEEDS_REVIEW,
    STATUS_IN_PROGRESS,
    STATUS_FAILED,
    STATUS_STALE,
}
