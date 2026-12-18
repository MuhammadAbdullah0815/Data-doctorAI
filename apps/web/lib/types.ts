export type StageStatus =
  | "not_started"
  | "ready"
  | "in_progress"
  | "needs_review"
  | "completed"
  | "failed"
  | "stale"
  | "unavailable";

export interface User {
  id: number;
  email: string;
  name: string;
  created_at: string;
}

export interface WorkflowStage {
  id: number;
  key: string;
  title: string;
  position: number;
  description: string;
  status: StageStatus;
  prerequisites_met: boolean;
  missing_prerequisites: string[];
  config: Record<string, unknown>;
  approved_at: string | null;
  latest_run: {
    id: number;
    number: number;
    status: string;
    started_at: string | null;
    finished_at: string | null;
    error: string | null;
  } | null;
  updated_at: string | null;
}

export interface Workflow {
  stages: WorkflowStage[];
  completed: number;
  total: number;
  progress: number;
  current_stage: string | null;
}

export interface Project {
  id: number;
  name: string;
  description: string;
  goal: string;
  task_type: string | null;
  target_column: string | null;
  positive_label: string | null;
  business_context: string;
  constraints_json: Record<string, unknown>;
  auto_mode: boolean;
  created_at: string;
  updated_at: string;
  workflow: Workflow;
  latest_dataset: {
    version_id: number;
    version_number: number;
    rows: number;
    columns: number;
    filename: string;
  } | null;
  experiment_count: number;
}

export interface ColumnStat {
  missing: number;
  missing_pct: number;
  unique: number;
  top_values: { value: string; count: number }[];
  samples: unknown[];
  mean?: number | null;
  median?: number | null;
  std?: number | null;
  min?: number | string | null;
  max?: number | string | null;
  q1?: number | null;
  q3?: number | null;
  skew?: number | null;
}

export interface ProfileColumn {
  name: string;
  dtype: string;
  semantic_type: string;
  nullable: boolean;
  stats: ColumnStat;
}

export interface Warning {
  code: string;
  severity: "info" | "warning" | "high";
  message: string;
  column?: string;
}

export interface TargetSuggestion {
  column: string;
  task_types: string[];
  reason: string;
  unique: number;
}

export interface DatasetProfile {
  shape: { rows: number; columns: number };
  sampled_rows: number;
  duplicate_rows: number;
  missing_cells: number;
  memory_bytes: number;
  columns: ProfileColumn[];
  correlations: Record<string, Record<string, number | null>>;
  class_distribution: Record<string, unknown>;
  warnings: Warning[];
  target_suggestions: TargetSuggestion[];
  generated_at: string;
}

export interface DatasetVersion {
  id: number;
  dataset_id: number;
  project_id?: number;
  version_number: number;
  original_filename: string;
  row_count?: number;
  column_count?: number;
  file_size?: number;
  sha256?: string;
  encoding?: string | null;
  status?: string;
  parent_version_id?: number | null;
  created_at?: string;
}

export interface DatasetVersionProfile {
  version: {
    id: number;
    dataset_id: number;
    version_number: number;
    original_filename: string;
    rows: number;
    columns: number;
    file_size: number;
    sha256: string;
    parent_version_id?: number | null;
    created_by_run_id?: number | null;
    created_at: string;
  };
  profile: DatasetProfile;
  column_details: {
    name: string;
    ordinal: number;
    dtype: string;
    semantic_type: string;
    nullable: boolean;
    missing_count: number;
    unique_count: number;
    stats: ColumnStat;
  }[];
}

export interface PreviewResponse {
  version_id: number;
  page: number;
  page_size: number;
  total: number;
  columns: { name: string; semantic_type: string; dtype: string }[];
  rows: Record<string, unknown>[];
  search_limited: boolean;
}

export interface Job {
  id: number;
  project_id: number | null;
  job_type: string;
  stage_key: string | null;
  workflow_run_id: number | null;
  status: "pending" | "queued" | "running" | "completed" | "failed" | "cancelled";
  progress: number;
  message: string;
  result_json: Record<string, unknown>;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface JobLogs {
  id: number;
  status: string;
  progress: number;
  message: string;
  logs: string;
  error: string | null;
}

export interface ActivityItem {
  id: number;
  project_id?: number | null;
  action: string;
  detail: Record<string, unknown>;
  created_at: string;
}

export interface DashboardData {
  counts: {
    projects: number;
    datasets: number;
    experiments: number;
    trained_models: number;
  };
  recent_projects: {
    id: number;
    name: string;
    task_type: string | null;
    updated_at: string;
  }[];
  activity: ActivityItem[];
}

export interface PlotlyFigure {
  data: Record<string, unknown>[];
  layout: Record<string, unknown>;
}

export interface DatasetListItem {
  id: number;
  name: string;
  created_at: string;
  versions: {
    id: number;
    version_number: number;
    original_filename: string;
    row_count: number;
    column_count: number;
    created_at: string;
    status: string;
    parent_version_id?: number | null;
    created_by_run_id?: number | null;
  }[];
}

export interface ModelInfo {
  key: string;
  name: string;
  task_types: string[];
  description: string;
  interpretable: boolean;
  needs_scaling: boolean;
  speed: string;
  default_params: Record<string, unknown>;
}

export interface Recommendation {
  key: string;
  name: string;
  reason: string;
  score: number;
}

export interface Experiment {
  id: number;
  project_id: number;
  name: string;
  task_type: string;
  algorithm_key: string;
  algorithm_name?: string;
  hyperparameters: Record<string, unknown>;
  feature_config_id: number | null;
  split_id: number | null;
  status: string;
  is_selected: boolean;
  created_at: string;
  latest_training_run?: {
    id: number;
    metrics: Record<string, number>;
    primary_metric: { name?: string; value?: number | null };
    finished_at: string | null;
  } | null;
}

export interface TrainingRun {
  id: number;
  experiment_id: number;
  project_id: number;
  run_id: number;
  job_id: number | null;
  split_id: number;
  seed: number;
  status: string;
  metrics: Record<string, unknown>;
  classes: unknown[];
  feature_names: string[];
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface TrainingRunSummary {
  id: number;
  experiment_id: number;
  experiment_name: string | null;
  algorithm_key: string | null;
  status: string;
  metrics: Record<string, number>;
  primary_metric: { name?: string; value?: number | null };
  created_at: string;
  finished_at: string | null;
}

export interface ClassificationReportRow {
  label: string;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  support: number;
}

export interface TrainingRunDetail extends TrainingRunSummary {
  seed: number;
  classes: string[];
  confusion_matrix: number[][] | null;
  classification_report: ClassificationReportRow[];
  figures: Record<string, PlotlyFigure>;
  feature_importance: { feature: string; importance: number }[];
  warnings: string[];
  model_path: string | null;
  validation_predictions_path: string | null;
  test_predictions_path: string | null;
  error: string | null;
  started_at: string | null;
}

export interface CleaningOperation {
  type: string;
  column: string | null;
  params: Record<string, unknown>;
}

export interface CleaningSuggestion extends CleaningOperation {
  reason: string;
  impact: number | null;
}

export interface CleaningReportItem extends CleaningOperation {
  sequence: number;
  rows_before: number;
  rows_after: number;
  columns_before: number;
  columns_after: number;
  rows_affected: number;
  [key: string]: unknown;
}

export interface CleaningPreview {
  dataset_version_id: number;
  shape_before: { rows: number; columns: number };
  shape_after: { rows: number; columns: number };
  missing_before: number;
  missing_after: number;
  operations: CleaningReportItem[];
  warnings: Warning[];
  sample_before: Record<string, unknown>[];
  sample_after: Record<string, unknown>[];
}

export interface CleaningHistoryVersion {
  id: number;
  dataset_id: number;
  version_number: number;
  original_filename: string;
  row_count: number;
  column_count: number;
  parent_version_id: number | null;
  created_at: string;
}

export interface CleaningHistoryOperation {
  id: number;
  type: string;
  column: string | null;
  params: Record<string, unknown>;
  rows_affected: number;
  sequence: number;
}

export interface CleaningHistoryItem {
  run_id: number;
  run_number: number;
  kind: "clean" | "restore" | "undo";
  status: string;
  created_at: string;
  finished_at: string | null;
  input_version: CleaningHistoryVersion | null;
  output_version: CleaningHistoryVersion | null;
  operations: CleaningHistoryOperation[];
  rows_affected: number;
  undoable: boolean;
}

export type DatePart =
  | "year"
  | "month"
  | "day"
  | "day_of_week"
  | "quarter"
  | "week_of_year"
  | "is_weekend"
  | "hour";

export interface FeatureItem {
  name: string;
  kind: "numeric" | "categorical" | "datetime";
  date_parts?: DatePart[];
}

export interface FeatureSelectionConfig {
  method: string;
  k: number;
  variance_threshold: number;
  estimator: string;
}

export interface FeatureSuggestion {
  dataset_version_id: number;
  target_column: string | null;
  task_type: string;
  features: FeatureItem[];
  ignored_columns: { name: string; reason: string }[];
  preprocessing: {
    numeric_imputation: string;
    categorical_imputation: string;
    scaling: string;
    encoding: string;
    max_categories: number;
    feature_selection: FeatureSelectionConfig;
  };
  warnings: string[];
}

export interface FeatureConfig {
  id: number;
  dataset_version_id: number;
  config: FeatureSuggestion & Record<string, unknown>;
  created_at: string;
}

export interface DatasetSplit {
  id: number;
  dataset_version_id: number;
  method: string;
  ratios: Record<string, number>;
  seed: number;
  counts: { train: number; validation: number; test: number };
  class_distribution: {
    target?: string | null;
    splits?: Record<string, Record<string, number>>;
    rows_removed_missing_target?: number;
  };
  test_used_at: string | null;
  created_at: string;
}

export interface ModelCatalogItem {
  key: string;
  name: string;
  description: string;
  family: string;
  default_params: Record<string, unknown>;
  param_grid: Record<string, unknown[]>;
  scoring: string | null;
  recommendation_score: number;
}

export interface TuningTrial {
  rank?: number;
  mean_test_score?: number | null;
  std_test_score?: number | null;
  params?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface TuningRun {
  id: number;
  experiment_id: number;
  experiment_name: string | null;
  status: string;
  search_config: Record<string, unknown>;
  best_params: Record<string, unknown>;
  best_score: number | null;
  trials: TuningTrial[];
  error: string | null;
  tuned_training_run_id: number | null;
  finished_at: string | null;
}

export interface FinalValidationResult {
  experiment_id: number;
  training_run_id: number;
  test_predictions_artifact_id: number;
  report_ids: number[];
  report_artifacts: {
    id: number;
    kind: string;
    size: number;
    sha256: string;
    filename: string;
  }[];
  metrics: Record<string, number>;
  primary_metric: { name?: string; value?: number | null };
  figures: Record<string, PlotlyFigure>;
  feature_importance: { feature: string; importance: number }[];
  classification_report: ClassificationReportRow[];
  confusion_matrix: number[][] | null;
  test_rows: number;
  test_reused: boolean;
}

export interface ReportItem {
  id: number;
  stage_key: string;
  kind: string;
  title: string;
  filename: string;
  size: number;
  created_at: string;
  download_url: string;
}

export interface GeneratedReport {
  id: number;
  kind: string;
  title: string;
  filename: string;
  size: number;
  sha256: string;
  download_url: string;
}

export interface EdaReportResult {
  message: string;
  dataset: {
    version_id: number;
    version_number: number;
    filename: string;
  };
  reports: GeneratedReport[];
}

export interface ArtifactExport {
  id: number;
  kind: string;
  filename: string;
  size: number;
  sha256: string;
  created_at: string;
  download_url: string;
}

export interface DatasetExport {
  id: number;
  filename: string;
  rows: number;
  columns: number;
  download_url: string;
}

export interface ProjectExports {
  dataset: DatasetExport | null;
  training_run_id: number | null;
  model: ArtifactExport | null;
  validation_predictions: ArtifactExport | null;
  test_predictions: ArtifactExport | null;
}

export interface ProjectResults {
  workflow: Workflow;
  dataset: {
    id: number;
    version_number: number;
    filename: string;
    rows: number;
    columns: number;
  } | null;
  feature_config: {
    id: number;
    feature_count: number;
    ignored_count: number;
    preprocessing: Record<string, unknown>;
  } | null;
  split: DatasetSplit | null;
  experiments: Experiment[];
  selected_experiment: { id: number; name: string; algorithm_key: string } | null;
  training_runs: TrainingRunSummary[];
  comparison: {
    experiment_id: number;
    name: string | null;
    algorithm_key: string | null;
    primary_metric: { name?: string; value?: number | null };
    metrics: Record<string, number>;
  }[];
  final_validation: FinalValidationResult | null;
  exports: ProjectExports;
  reports: ReportItem[];
}
