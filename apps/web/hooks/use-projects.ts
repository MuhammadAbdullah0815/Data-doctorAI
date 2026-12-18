"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type { DashboardData, Project } from "@/lib/types";

interface ProjectList {
  items: Project[];
  page: number;
  page_size: number;
  total: number;
}

export function useProjects(params: { page?: number; page_size?: number } = {}) {
  const search = new URLSearchParams();
  if (params.page) search.set("page", String(params.page));
  if (params.page_size) search.set("page_size", String(params.page_size));
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return useQuery({
    queryKey: qk.projects(params),
    queryFn: () => api<ProjectList>(`/projects${suffix}`),
  });
}

export function useProject(projectId: number | string) {
  return useQuery({
    queryKey: qk.project(projectId),
    queryFn: () => api<Project>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; description: string }) =>
      api<Project>("/projects", { method: "POST", body: payload }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: qk.dashboard });
    },
  });
}

export function useUpdateProject(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api<Project>(`/projects/${projectId}`, { method: "PATCH", body: payload }),
    onSuccess: (project) => {
      queryClient.setQueryData(qk.project(projectId), project);
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: qk.dashboard });
    },
  });
}

export function useDeleteProject(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ message: string }>(`/projects/${projectId}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: qk.dashboard });
    },
  });
}

export function useDashboard() {
  return useQuery({
    queryKey: qk.dashboard,
    queryFn: () => api<DashboardData>("/dashboard"),
  });
}

export function useProjectActivity(projectId: number | string) {
  return useQuery({
    queryKey: qk.activity(projectId),
    queryFn: () =>
      api<{
        items: {
          id: number;
          action: string;
          detail: Record<string, unknown>;
          created_at: string;
        }[];
      }>(`/projects/${projectId}/activity`),
    enabled: Boolean(projectId),
  });
}

export function useSaveProblemDefinition(projectId: number | string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      goal: string;
      task_type: string;
      target_column: string | null;
      positive_label: string | null;
      business_context: string;
      constraints: Record<string, unknown>;
    }) =>
      api<Project>(`/projects/${projectId}/problem-definition`, {
        method: "PUT",
        body: payload,
      }),
    onSuccess: (project) => {
      queryClient.setQueryData(qk.project(projectId), project);
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
