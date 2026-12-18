"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type {
  CleaningHistoryItem,
  CleaningOperation,
  CleaningPreview,
  CleaningSuggestion,
  DatasetSplit,
  EdaReportResult,
  Experiment,
  FeatureConfig,
  FeatureItem,
  FeatureSuggestion,
  Job,
  ModelCatalogItem,
  Project,
  ProjectResults,
  ReportItem,
  TrainingRunDetail,
  TrainingRunSummary,
  TuningRun,
} from "@/lib/types";

function invalidateProject(queryClient: ReturnType<typeof useQueryClient>, projectId: number | string) {
  queryClient.invalidateQueries({ queryKey: qk.project(projectId) });
  queryClient.invalidateQueries({ queryKey: qk.results(projectId) });
}

function invalidateDatasetState(
  queryClient: ReturnType<typeof useQueryClient>,
  projectId: number | string,
) {
  invalidateProject(queryClient, projectId);
  queryClient.invalidateQueries({ queryKey: qk.latestDataset(projectId) });
  queryClient.invalidateQueries({ queryKey: qk.datasets(projectId) });
  queryClient.invalidateQueries({ queryKey: qk.cleaningHistory(projectId) });
}

export function useJob(jobId: number | string | null) {
  return useQuery({
    queryKey: qk.job(jobId ?? "none"),
    queryFn: () => api<Job>(`/jobs/${jobId}`),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "pending" || status === "queued" || status === "running"
        ? 1000
        : false;
    },
  });
}

export function useCompleteEda(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (versionId?: number) =>
      api<{ message: string; workflow: Project["workflow"] }>(
        `/projects/${projectId}/eda/complete${versionId ? `?dataset_version_id=${versionId}` : ""}`,
        { method: "POST" },
      ),
    onSuccess: () => invalidateProject(queryClient, projectId),
  });
}

export function useGenerateEdaReport(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (versionId?: number) =>
      api<EdaReportResult>(
        `/projects/${projectId}/eda/report${versionId ? `?dataset_version_id=${versionId}` : ""}`,
        { method: "POST" },
      ),
    onSuccess: () => {
      invalidateProject(queryClient, projectId);
      queryClient.invalidateQueries({ queryKey: qk.reports(projectId) });
    },
  });
}

export function useCleaningSuggestions(
  projectId: number | string,
  versionId: number | string | null,
) {
  return useQuery({
    queryKey: qk.cleaningSuggestions(projectId, versionId ?? "none"),
    queryFn: () =>
      api<{
        dataset_version_id: number | null;
        suggestions: CleaningSuggestion[];
        target_column: string | null;
      }>(`/projects/${projectId}/cleaning/suggestions?dataset_version_id=${versionId}`),
    enabled: Boolean(projectId && versionId),
  });
}

export function useCleaningHistory(projectId: number | string) {
  return useQuery({
    queryKey: qk.cleaningHistory(projectId),
    queryFn: () =>
      api<{ items: CleaningHistoryItem[] }>(`/projects/${projectId}/cleaning/history`),
    enabled: Boolean(projectId),
  });
}

type CleaningRestoreResponse = {
  message: string;
  version: { id: number; version_number: number; row_count: number; column_count: number };
  result: { kind: "restore" | "undo"; restore_from_version_id: number };
  workflow: Project["workflow"];
};

export function useUndoCleaning(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (runId: number) =>
      api<CleaningRestoreResponse>(`/projects/${projectId}/cleaning/runs/${runId}/undo`, {
        method: "POST",
      }),
    onSuccess: () => invalidateDatasetState(queryClient, projectId),
  });
}

export function useRestoreCleaningVersion(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (versionId: number) =>
      api<CleaningRestoreResponse>(
        `/projects/${projectId}/cleaning/versions/${versionId}/restore`,
        { method: "POST" },
      ),
    onSuccess: () => invalidateDatasetState(queryClient, projectId),
  });
}

export function usePreviewCleaning(projectId: number | string) {
  return useMutation({
    mutationFn: (payload: { dataset_version_id: number; operations: CleaningOperation[] }) =>
      api<CleaningPreview>(`/projects/${projectId}/cleaning/preview`, {
        method: "POST",
        body: payload,
      }),
  });
}

export function useApplyCleaning(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      dataset_version_id: number;
      operations: CleaningOperation[];
      approved: boolean;
    }) =>
      api<{
        message: string;
        version: { id: number; version_number: number; row_count: number; column_count: number };
        profile: unknown;
        result: CleaningPreview;
        workflow: Project["workflow"];
      }>(`/projects/${projectId}/cleaning/apply`, { method: "POST", body: payload }),
    onSuccess: () => {
      invalidateDatasetState(queryClient, projectId);
    },
  });
}

export function useFeatureSuggestions(
  projectId: number | string,
  versionId: number | string | null,
) {
  return useQuery({
    queryKey: qk.featureSuggestions(projectId, versionId ?? "none"),
    queryFn: () =>
      api<FeatureSuggestion>(
        `/projects/${projectId}/features/suggestions?dataset_version_id=${versionId}`,
      ),
    enabled: Boolean(projectId && versionId),
  });
}

export function useLatestFeatures(projectId: number | string) {
  return useQuery({
    queryKey: qk.latestFeatures(projectId),
    queryFn: () =>
      api<{ feature_config: FeatureConfig | null }>(`/projects/${projectId}/features/latest`),
    enabled: Boolean(projectId),
  });
}

export function useCreateFeatures(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      dataset_version_id: number;
      config: {
        features: FeatureItem[];
        preprocessing: FeatureSuggestion["preprocessing"];
      };
    }) =>
      api<{ message: string; feature_config_id: number; workflow: Project["workflow"] }>(
        `/projects/${projectId}/features`,
        { method: "POST", body: payload },
      ),
    onSuccess: () => {
      invalidateProject(queryClient, projectId);
      queryClient.invalidateQueries({ queryKey: qk.latestFeatures(projectId) });
    },
  });
}

export function useLatestSplit(projectId: number | string) {
  return useQuery({
    queryKey: qk.latestSplit(projectId),
    queryFn: () =>
      api<{ split: DatasetSplit | null }>(`/projects/${projectId}/splits/latest`),
    enabled: Boolean(projectId),
  });
}

export function useCreateSplit(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      dataset_version_id: number;
      method: string;
      ratios: Record<string, number>;
      seed: number;
      group_column?: string | null;
      time_column?: string | null;
      stratify: boolean;
      target_column?: string | null;
    }) =>
      api<{
        message: string;
        split: DatasetSplit;
        result: Record<string, unknown>;
        workflow: Project["workflow"];
      }>(`/projects/${projectId}/splits`, { method: "POST", body: payload }),
    onSuccess: () => {
      invalidateProject(queryClient, projectId);
      queryClient.invalidateQueries({ queryKey: qk.latestSplit(projectId) });
    },
  });
}

export function useModelCatalog(projectId: number | string) {
  return useQuery({
    queryKey: qk.modelCatalog(projectId),
    queryFn: () =>
      api<{
        task_type: string | null;
        target_column: string | null;
        row_count: number;
        class_count: number | null;
        catalog: ModelCatalogItem[];
        recommended: ModelCatalogItem[];
      }>(`/projects/${projectId}/models`),
    enabled: Boolean(projectId),
  });
}

export function useExperiments(projectId: number | string) {
  return useQuery({
    queryKey: qk.experiments(projectId),
    queryFn: () => api<{ items: Experiment[] }>(`/projects/${projectId}/experiments`),
    enabled: Boolean(projectId),
  });
}

export function useCreateExperiment(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      name: string;
      algorithm_key: string;
      hyperparameters: Record<string, unknown>;
    }) =>
      api<{ message: string; experiment: Experiment; workflow: Project["workflow"] }>(
        `/projects/${projectId}/experiments`,
        { method: "POST", body: payload },
      ),
    onSuccess: () => {
      invalidateProject(queryClient, projectId);
      queryClient.invalidateQueries({ queryKey: qk.experiments(projectId) });
    },
  });
}

export function useSelectExperiment(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (experimentId: number) =>
      api<{ experiment_id: number; is_selected: boolean }>(
        `/projects/${projectId}/experiments/${experimentId}/select`,
        { method: "POST" },
      ),
    onSuccess: () => {
      invalidateProject(queryClient, projectId);
      queryClient.invalidateQueries({ queryKey: qk.experiments(projectId) });
    },
  });
}

export function useTrainExperiment(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (experimentId: number) =>
      api<{ job_id: number; training_run_id: number; experiment_id: number; status: string }>(
        `/projects/${projectId}/experiments/${experimentId}/train`,
        { method: "POST" },
      ),
    onSuccess: () => {
      invalidateProject(queryClient, projectId);
      queryClient.invalidateQueries({ queryKey: qk.experiments(projectId) });
      queryClient.invalidateQueries({ queryKey: qk.trainingRuns(projectId) });
    },
  });
}

export function useTrainingRuns(projectId: number | string) {
  return useQuery({
    queryKey: qk.trainingRuns(projectId),
    queryFn: () => api<{ items: TrainingRunSummary[] }>(`/projects/${projectId}/training-runs`),
    enabled: Boolean(projectId),
  });
}

export function useTrainingRun(projectId: number | string, runId: number | string | null) {
  return useQuery({
    queryKey: qk.trainingRun(projectId, runId ?? "none"),
    queryFn: () => api<TrainingRunDetail>(`/projects/${projectId}/training-runs/${runId}`),
    enabled: Boolean(projectId && runId),
  });
}

export function useStartTuning(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      experiment_id: number;
      search_mode: string;
      n_iter: number;
      cv_folds: number;
      time_budget_seconds: number;
    }) =>
      api<{ job_id: number; tuning_run_id: number; experiment_id: number; status: string }>(
        `/projects/${projectId}/experiments/${payload.experiment_id}/tune`,
        {
          method: "POST",
          body: {
            search_mode: payload.search_mode,
            n_iter: payload.n_iter,
            cv_folds: payload.cv_folds,
            time_budget_seconds: payload.time_budget_seconds,
          },
        },
      ),
    onSuccess: () => {
      invalidateProject(queryClient, projectId);
      queryClient.invalidateQueries({ queryKey: qk.experiments(projectId) });
      queryClient.invalidateQueries({ queryKey: qk.trainingRuns(projectId) });
    },
  });
}

export function useTuningRun(projectId: number | string, runId: number | string | null) {
  return useQuery({
    queryKey: qk.tuningRun(projectId, runId ?? "none"),
    queryFn: () => api<TuningRun>(`/projects/${projectId}/tuning-runs/${runId}`),
    enabled: Boolean(projectId && runId),
  });
}

export function useStartFinalValidation(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { experiment_id: number; confirm_test_reuse: boolean }) =>
      api<{
        job_id: number;
        workflow_run_id: number;
        experiment_id: number;
        training_run_id: number;
        status: string;
      }>(`/projects/${projectId}/final-validation`, { method: "POST", body: payload }),
    onSuccess: () => invalidateProject(queryClient, projectId),
  });
}

export function useProjectResults(projectId: number | string) {
  return useQuery({
    queryKey: qk.results(projectId),
    queryFn: () => api<ProjectResults>(`/projects/${projectId}/results`),
    enabled: Boolean(projectId),
  });
}

export function useReports(projectId: number | string) {
  return useQuery({
    queryKey: qk.reports(projectId),
    queryFn: () => api<{ items: ReportItem[] }>(`/projects/${projectId}/reports`),
    enabled: Boolean(projectId),
  });
}
