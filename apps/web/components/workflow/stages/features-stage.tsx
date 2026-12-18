"use client";

import {
  ArrowRight,
  CheckCircle2,
  Database,
  Loader2,
  Save,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useLatestDataset } from "@/hooks/use-datasets";
import {
  useCreateFeatures,
  useFeatureSuggestions,
  useLatestFeatures,
} from "@/hooks/use-ml";
import { getApiErrorMessage } from "@/lib/api";
import { STAGE_META } from "@/lib/stages";
import type { DatePart, FeatureItem, FeatureSuggestion, WorkflowStage } from "@/lib/types";
import { formatDate, titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

const DATE_PART_OPTIONS: { value: DatePart; label: string }[] = [
  { value: "year", label: "Year" },
  { value: "month", label: "Month" },
  { value: "day", label: "Day" },
  { value: "day_of_week", label: "Day of week" },
  { value: "quarter", label: "Quarter" },
  { value: "week_of_year", label: "Week" },
  { value: "is_weekend", label: "Weekend" },
  { value: "hour", label: "Hour" },
];

const SELECTION_METHODS = [
  { value: "none", label: "Keep all features" },
  { value: "variance", label: "Variance threshold" },
  { value: "select_k_best", label: "Select K best" },
  { value: "mutual_info", label: "Mutual information" },
  { value: "rfe", label: "Recursive elimination (RFE)" },
  { value: "model", label: "Model-based selection" },
];

export function FeaturesStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: latest, isLoading } = useLatestDataset(projectId);
  const version = latest?.version ?? null;
  const { data: suggestions, isLoading: suggestionsLoading } = useFeatureSuggestions(
    projectId,
    version?.id ?? null,
  );
  const { data: saved } = useLatestFeatures(projectId);
  const createFeatures = useCreateFeatures(projectId);

  const [selected, setSelected] = useState<FeatureItem[]>([]);
  const [preprocessing, setPreprocessing] = useState<
    FeatureSuggestion["preprocessing"] | null
  >(null);

  useEffect(() => {
    if (!suggestions) return;
    setSelected(suggestions.features);
    setPreprocessing(suggestions.preprocessing);
  }, [suggestions]);

  const ignored = useMemo(
    () =>
      suggestions?.ignored_columns.filter(
        (column) => !selected.some((feature) => feature.name === column.name),
      ) ?? [],
    [selected, suggestions?.ignored_columns],
  );
  const supervised =
    suggestions?.task_type === "classification" || suggestions?.task_type === "regression";
  const selectionMethods = SELECTION_METHODS.filter(
    (option) => supervised || option.value === "none" || option.value === "variance",
  );

  function toggleFeature(feature: FeatureItem) {
    setSelected((current) =>
      current.some((item) => item.name === feature.name)
        ? current.filter((item) => item.name !== feature.name)
        : [...current, feature],
    );
  }

  function toggleDatePart(featureName: string, part: DatePart) {
    setSelected((current) =>
      current.map((feature) => {
        if (feature.name !== featureName || feature.kind !== "datetime") {
          return feature;
        }
        const parts = feature.date_parts ?? [];
        if (parts.includes(part)) {
          if (parts.length === 1) return feature;
          return { ...feature, date_parts: parts.filter((item) => item !== part) };
        }
        return { ...feature, date_parts: [...parts, part] };
      }),
    );
  }

  function handleSave() {
    if (!version || !suggestions || !preprocessing) return;
    if (!selected.length) {
      toast.error("Select at least one feature column.");
      return;
    }
    createFeatures.mutate(
      {
        dataset_version_id: version.id,
        config: { features: selected, preprocessing },
      },
      {
        onSuccess: () => toast.success("Feature configuration saved"),
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  }

  if (isLoading || suggestionsLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!version) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={5}
          title={STAGE_META.features.title}
          description={STAGE_META.features.description}
          status={stage.status}
          icon={STAGE_META.features.icon}
        />
        <EmptyState
          icon={Database}
          title="No dataset available"
          description="Upload a dataset before preparing features."
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/upload`}>Upload a dataset</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={5}
        title={STAGE_META.features.title}
        description={STAGE_META.features.description}
        status={stage.status}
        icon={STAGE_META.features.icon}
        actions={<Badge variant="outline">Dataset v{version.version_number}</Badge>}
      />

      {saved?.feature_config ? (
        <div className="flex items-start gap-3 rounded-xl border border-success/20 bg-success/5 p-4 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <div>
            <p className="font-medium text-success">Active feature configuration</p>
            <p className="mt-0.5 text-muted-foreground">
              {saved.feature_config.config.features.length} features ·{" "}
              {saved.feature_config.config.ignored_columns.length} ignored · saved{" "}
              {formatDate(saved.feature_config.created_at)}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Feature columns</CardTitle>
              <Badge variant="secondary">{selected.length} selected</Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              {suggestions?.features.length ? (
                suggestions.features.map((feature) => {
                  const selectedFeature = selected.find((item) => item.name === feature.name);
                  const active = Boolean(selectedFeature);
                  const parts = selectedFeature?.date_parts ?? feature.date_parts ?? [];
                  return (
                    <div
                      key={feature.name}
                      className={`rounded-xl border transition ${
                        active
                          ? "border-primary/30 bg-primary/5"
                          : "hover:border-primary/20 hover:bg-muted/40"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleFeature(feature)}
                        className="flex w-full items-center justify-between p-3 text-left"
                      >
                        <div>
                          <p className="text-sm font-medium">{feature.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {feature.kind === "datetime"
                              ? `Date feature, ${parts.length} components`
                              : `${titleCase(feature.kind)} feature`}
                          </p>
                        </div>
                        <Badge variant={active ? "success" : "outline"}>
                          {active ? "Included" : "Excluded"}
                        </Badge>
                      </button>
                      {active && feature.kind === "datetime" ? (
                        <div className="flex flex-wrap gap-1 border-t px-3 py-2">
                          {DATE_PART_OPTIONS.map((option) => {
                            const enabled = parts.includes(option.value);
                            return (
                              <button
                                key={option.value}
                                type="button"
                                aria-pressed={enabled}
                                disabled={enabled && parts.length === 1}
                                onClick={() => toggleDatePart(feature.name, option.value)}
                                className={`rounded-md border px-2 py-1 text-[11px] transition ${
                                  enabled
                                    ? "border-primary/30 bg-primary/10 text-primary"
                                    : "text-muted-foreground hover:border-primary/20"
                                } disabled:cursor-not-allowed disabled:opacity-60`}
                              >
                                {option.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <div className="space-y-2 py-6 text-center text-sm text-muted-foreground">
                  <TriangleAlert className="mx-auto h-5 w-5 text-warning" />
                  <p>No usable predictor columns were identified.</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Excluded columns</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {ignored.length ? (
                ignored.map((column) => (
                  <div key={column.name} className="rounded-xl border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{column.name}</p>
                      <Badge variant="outline">Ignored</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{column.reason}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  All available columns are included in the feature configuration.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Preprocessing pipeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {preprocessing ? (
                <>
                  <div className="space-y-2">
                    <Label>Numeric imputation</Label>
                    <Select
                      value={preprocessing.numeric_imputation}
                      onChange={(event) =>
                        setPreprocessing((current) =>
                          current ? { ...current, numeric_imputation: event.target.value } : current,
                        )
                      }
                    >
                      <option value="median">Median</option>
                      <option value="mean">Mean</option>
                      <option value="constant">Constant</option>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Categorical imputation</Label>
                    <Select
                      value={preprocessing.categorical_imputation}
                      onChange={(event) =>
                        setPreprocessing((current) =>
                          current
                            ? { ...current, categorical_imputation: event.target.value }
                            : current,
                        )
                      }
                    >
                      <option value="most_frequent">Most frequent</option>
                      <option value="constant">Constant</option>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Scaling</Label>
                    <Select
                      value={preprocessing.scaling}
                      onChange={(event) =>
                        setPreprocessing((current) =>
                          current ? { ...current, scaling: event.target.value } : current,
                        )
                      }
                    >
                      <option value="standard">Standard scaler</option>
                      <option value="robust">Robust scaler</option>
                      <option value="none">No scaling</option>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Encoding</Label>
                    <Select
                      value={preprocessing.encoding}
                      onChange={(event) =>
                        setPreprocessing((current) =>
                          current ? { ...current, encoding: event.target.value } : current,
                        )
                      }
                    >
                      <option value="onehot">One-hot encoding</option>
                      <option value="ordinal">Ordinal encoding</option>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Feature selection</Label>
                    <Select
                      value={preprocessing.feature_selection.method}
                      onChange={(event) =>
                        setPreprocessing((current) =>
                          current
                            ? {
                                ...current,
                                feature_selection: {
                                  ...current.feature_selection,
                                  method: event.target.value,
                                },
                              }
                            : current,
                        )
                      }
                    >
                      {selectionMethods.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  {preprocessing.feature_selection.method === "variance" ? (
                    <div className="space-y-2">
                      <Label>Variance threshold</Label>
                      <Input
                        type="number"
                        min={0}
                        max={1}
                        step={0.01}
                        value={preprocessing.feature_selection.variance_threshold}
                        onChange={(event) =>
                          setPreprocessing((current) =>
                            current
                              ? {
                                  ...current,
                                  feature_selection: {
                                    ...current.feature_selection,
                                    variance_threshold: Math.max(
                                      0,
                                      Math.min(1, Number(event.target.value) || 0),
                                    ),
                                  },
                                }
                              : current,
                          )
                        }
                      />
                    </div>
                  ) : null}
                  {preprocessing.feature_selection.method !== "none" &&
                  preprocessing.feature_selection.method !== "variance" ? (
                    <div className="space-y-2">
                      <Label>Features to keep</Label>
                      <Input
                        type="number"
                        min={1}
                        max={200}
                        value={preprocessing.feature_selection.k}
                        onChange={(event) =>
                          setPreprocessing((current) =>
                            current
                              ? {
                                  ...current,
                                  feature_selection: {
                                    ...current.feature_selection,
                                    k: Math.max(1, Math.min(200, Number(event.target.value) || 1)),
                                  },
                                }
                              : current,
                          )
                        }
                      />
                    </div>
                  ) : null}
                  {["rfe", "model"].includes(preprocessing.feature_selection.method) ? (
                    <div className="space-y-2">
                      <Label>Selection estimator</Label>
                      <Select
                        value={preprocessing.feature_selection.estimator}
                        onChange={(event) =>
                          setPreprocessing((current) =>
                            current
                              ? {
                                  ...current,
                                  feature_selection: {
                                    ...current.feature_selection,
                                    estimator: event.target.value,
                                  },
                                }
                              : current,
                          )
                        }
                      >
                        <option value="linear">Linear model</option>
                        <option value="tree">Tree ensemble</option>
                      </Select>
                    </div>
                  ) : null}
                  <p className="rounded-lg border bg-muted/30 p-3 text-[11px] leading-5 text-muted-foreground">
                    All imputers, encoders, scalers, and feature selectors fit on the training
                    split only. The validation and locked test sets are transformed with training
                    statistics to prevent leakage.
                  </p>
                </>
              ) : null}

              <Button
                onClick={handleSave}
                disabled={!selected.length || createFeatures.isPending}
                className="w-full"
              >
                {createFeatures.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                Save feature configuration
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Target and task</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Task type</span>
                <Badge variant="secondary">{titleCase(suggestions?.task_type ?? "")}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Target column</span>
                <span className="font-medium">{suggestions?.target_column ?? "None"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Dataset version</span>
                <span className="font-medium">v{version.version_number}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {stage.status === "completed" ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/split`}>
              Continue to split
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
