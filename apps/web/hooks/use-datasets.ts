"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, apiUpload, type UploadProgress } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type {
  DatasetListItem,
  DatasetVersionProfile,
  PreviewResponse,
  Project,
} from "@/lib/types";

export function useProjectDatasets(projectId: number | string) {
  return useQuery({
    queryKey: qk.datasets(projectId),
    queryFn: () => api<{ items: DatasetListItem[] }>(`/projects/${projectId}/datasets`),
    enabled: Boolean(projectId),
  });
}

export function useLatestDataset(projectId: number | string) {
  return useQuery({
    queryKey: qk.latestDataset(projectId),
    queryFn: () =>
      api<{ version: DatasetVersionProfile["version"] | null; profile: DatasetVersionProfile["profile"] | null }>(
        `/projects/${projectId}/datasets/latest`,
      ),
    enabled: Boolean(projectId),
  });
}

export function useDatasetVersion(projectId: number | string, versionId: number | string) {
  return useQuery({
    queryKey: qk.datasetVersion(projectId, versionId),
    queryFn: () =>
      api<DatasetVersionProfile>(`/projects/${projectId}/datasets/versions/${versionId}/profile`),
    enabled: Boolean(projectId && versionId),
  });
}

export function usePreview(
  projectId: number | string,
  versionId: number | string,
  params: {
    page: number;
    page_size: number;
    sort_by?: string;
    sort_dir?: string;
    search?: string;
  },
) {
  const search = new URLSearchParams({
    page: String(params.page),
    page_size: String(params.page_size),
  });
  if (params.sort_by) search.set("sort_by", params.sort_by);
  if (params.sort_dir) search.set("sort_dir", params.sort_dir);
  if (params.search) search.set("search", params.search);
  return useQuery({
    queryKey: qk.preview(projectId, versionId, params),
    queryFn: () =>
      api<PreviewResponse>(
        `/projects/${projectId}/datasets/versions/${versionId}/preview?${search.toString()}`,
      ),
    enabled: Boolean(projectId && versionId),
    placeholderData: (previous) => previous,
  });
}

export function useUploadDataset(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      file: File;
      datasetId?: number;
      name?: string;
      onProgress?: (progress: UploadProgress) => void;
      signal?: AbortSignal;
    }) => {
      const form = new FormData();
      form.append("file", payload.file);
      if (payload.datasetId) form.append("dataset_id", String(payload.datasetId));
      if (payload.name) form.append("name", payload.name);
      return apiUpload<{
        dataset: { id: number; name: string; project_id: number };
        version: {
          id: number;
          version_number: number;
          original_filename: string;
          row_count: number;
          column_count: number;
          file_size: number;
          encoding: string | null;
        };
        profile: DatasetVersionProfile["profile"];
        workflow: Project["workflow"];
      }>(`/projects/${projectId}/datasets/upload`, form, {
        onProgress: payload.onProgress,
        signal: payload.signal,
      });
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: qk.latestDataset(projectId) });
      queryClient.invalidateQueries({ queryKey: qk.datasets(projectId) });
      queryClient.invalidateQueries({ queryKey: qk.project(projectId) });
      queryClient.setQueryData(qk.datasetVersion(projectId, result.version.id), {
        version: result.version,
        profile: result.profile,
        column_details: [],
      });
    },
  });
}

export function useConfirmTarget(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      versionId: number | string;
      target_column: string | null;
      positive_label: string | null;
    }) =>
      api<{ message: string; project: Record<string, unknown>; workflow: Project["workflow"] }>(
        `/projects/${projectId}/datasets/versions/${payload.versionId}/confirm-target`,
        {
          method: "POST",
          body: {
            target_column: payload.target_column,
            positive_label: payload.positive_label,
          },
        },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.project(projectId) });
      queryClient.invalidateQueries({ queryKey: qk.latestDataset(projectId) });
    },
  });
}
