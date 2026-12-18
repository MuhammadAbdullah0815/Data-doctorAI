import {
  BarChart3,
  Bot,
  CheckCircle2,
  Database,
  FlaskConical,
  GitCompareArrows,
  Layers,
  Rocket,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Target,
  type LucideIcon,
} from "lucide-react";

import type { StageStatus } from "./types";

export interface StageMeta {
  key: string;
  title: string;
  short: string;
  description: string;
  icon: LucideIcon;
}

export const STAGE_META: Record<string, StageMeta> = {
  problem_definition: {
    key: "problem_definition",
    title: "Problem definition",
    short: "Problem",
    description: "Set the goal, task type, target, and success criteria.",
    icon: Target,
  },
  upload: {
    key: "upload",
    title: "Data upload",
    short: "Data",
    description: "Upload a CSV or Excel dataset and validate its structure.",
    icon: Database,
  },
  eda: {
    key: "eda",
    title: "Exploratory analysis",
    short: "Explore",
    description: "Profile distributions, missingness, correlations, and quality.",
    icon: BarChart3,
  },
  cleaning: {
    key: "cleaning",
    title: "Cleaning",
    short: "Clean",
    description: "Resolve quality issues with explicit, reversible operations.",
    icon: Scissors,
  },
  features: {
    key: "features",
    title: "Feature preparation",
    short: "Features",
    description: "Plan encodings, scaling, transforms, and feature selection.",
    icon: Layers,
  },
  split: {
    key: "split",
    title: "Dataset split",
    short: "Split",
    description: "Create reproducible train, validation, and locked test sets.",
    icon: GitCompareArrows,
  },
  model_selection: {
    key: "model_selection",
    title: "Model selection",
    short: "Models",
    description: "Choose algorithms and configure experiments.",
    icon: Bot,
  },
  training: {
    key: "training",
    title: "Model training",
    short: "Train",
    description: "Fit leakage-safe pipelines on the training split.",
    icon: FlaskConical,
  },
  evaluation: {
    key: "evaluation",
    title: "Evaluation",
    short: "Evaluate",
    description: "Review validation metrics, plots, and error analysis.",
    icon: CheckCircle2,
  },
  tuning: {
    key: "tuning",
    title: "Hyperparameter tuning",
    short: "Tune",
    description: "Search parameter combinations without touching the test set.",
    icon: SlidersHorizontal,
  },
  final_validation: {
    key: "final_validation",
    title: "Final validation",
    short: "Results",
    description: "Evaluate once on the locked test set and export results.",
    icon: Rocket,
  },
};

export const STAGE_ORDER = Object.keys(STAGE_META);

export const STATUS_LABEL: Record<StageStatus, string> = {
  not_started: "Not started",
  ready: "Ready",
  in_progress: "Running",
  needs_review: "Needs review",
  completed: "Complete",
  failed: "Failed",
  stale: "Needs refresh",
  unavailable: "Unavailable",
};

export const STATUS_VARIANT: Record<
  StageStatus,
  "default" | "secondary" | "outline" | "success" | "warning" | "destructive" | "info"
> = {
  not_started: "secondary",
  ready: "info",
  in_progress: "default",
  needs_review: "warning",
  completed: "success",
  failed: "destructive",
  stale: "warning",
  unavailable: "outline",
};

export const TASK_TYPE_LABEL: Record<string, string> = {
  regression: "Regression",
  classification: "Classification",
  clustering: "Clustering",
  anomaly_detection: "Anomaly detection",
};

export const EDA_ICON = Sparkles;
