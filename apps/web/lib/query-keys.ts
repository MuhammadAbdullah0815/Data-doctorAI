export const qk = {
  me: ["me"] as const,
  dashboard: ["dashboard"] as const,
  projects: (params?: Record<string, unknown>) => ["projects", params ?? {}] as const,
  project: (id: number | string) => ["project", String(id)] as const,
  activity: (id: number | string) => ["project", String(id), "activity"] as const,
  datasets: (id: number | string) => ["project", String(id), "datasets"] as const,
  latestDataset: (id: number | string) =>
    ["project", String(id), "datasets", "latest"] as const,
  datasetVersion: (id: number | string, versionId: number | string) =>
    ["project", String(id), "datasets", "version", String(versionId)] as const,
  preview: (id: number | string, versionId: number | string, params: Record<string, unknown>) =>
    [
      "project",
      String(id),
      "datasets",
      "version",
      String(versionId),
      "preview",
      params,
    ] as const,
  job: (id: number | string) => ["job", String(id)] as const,
  jobLogs: (id: number | string) => ["job", String(id), "logs"] as const,
  stages: (id: number | string) => ["project", String(id), "stages"] as const,
  cleaningSuggestions: (id: number | string, versionId: number | string) =>
    ["project", String(id), "cleaning", "suggestions", String(versionId)] as const,
  cleaningHistory: (id: number | string) =>
    ["project", String(id), "cleaning", "history"] as const,
  featureSuggestions: (id: number | string, versionId: number | string) =>
    ["project", String(id), "features", "suggestions", String(versionId)] as const,
  latestFeatures: (id: number | string) =>
    ["project", String(id), "features", "latest"] as const,
  latestSplit: (id: number | string) =>
    ["project", String(id), "splits", "latest"] as const,
  modelCatalog: (id: number | string) => ["project", String(id), "models"] as const,
  experiments: (id: number | string) =>
    ["project", String(id), "experiments"] as const,
  trainingRuns: (id: number | string) =>
    ["project", String(id), "training-runs"] as const,
  trainingRun: (id: number | string, runId: number | string) =>
    ["project", String(id), "training-runs", String(runId)] as const,
  tuningRun: (id: number | string, runId: number | string) =>
    ["project", String(id), "tuning-runs", String(runId)] as const,
  results: (id: number | string) => ["project", String(id), "results"] as const,
  reports: (id: number | string) => ["project", String(id), "reports"] as const,
};
