"use client";

import {
  ArrowRight,
  CheckCircle2,
  Database,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { WarningList } from "@/components/datasets/warning-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjectDatasets, useLatestDataset } from "@/hooks/use-datasets";
import {
  useApplyCleaning,
  useCleaningHistory,
  useCleaningSuggestions,
  usePreviewCleaning,
  useRestoreCleaningVersion,
  useUndoCleaning,
} from "@/hooks/use-ml";
import { getApiErrorMessage } from "@/lib/api";
import { STAGE_META } from "@/lib/stages";
import type {
  CleaningOperation,
  CleaningPreview,
  CleaningSuggestion,
  WorkflowStage,
} from "@/lib/types";
import { formatNumber, formatRelative, titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

const OPERATION_OPTIONS = [
  "fill_missing",
  "drop_missing_rows",
  "drop_duplicates",
  "drop_column",
  "clip_outliers",
  "cast_type",
  "replace_values",
  "strip_whitespace",
];

const HISTORY_KIND_LABEL = {
  clean: "Cleaning applied",
  restore: "Version restored",
  undo: "Cleaning undone",
};

function operationLabel(operation: CleaningOperation) {
  return `${titleCase(operation.type)}${operation.column ? ` · ${operation.column}` : ""}`;
}

export function CleaningStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: latest, isLoading } = useLatestDataset(projectId);
  const { data: datasets } = useProjectDatasets(projectId);
  const version = latest?.version ?? null;
  const profile = latest?.profile ?? null;
  const { data: suggestionData } = useCleaningSuggestions(projectId, version?.id ?? null);
  const { data: cleaningHistory } = useCleaningHistory(projectId);
  const previewMutation = usePreviewCleaning(projectId);
  const applyMutation = useApplyCleaning(projectId);
  const undoMutation = useUndoCleaning(projectId);
  const restoreMutation = useRestoreCleaningVersion(projectId);

  const [operations, setOperations] = useState<CleaningOperation[]>([]);
  const [preview, setPreview] = useState<CleaningPreview | null>(null);
  const [manualType, setManualType] = useState("fill_missing");
  const [manualColumn, setManualColumn] = useState("");
  const [manualParam, setManualParam] = useState("");

  const columns = useMemo(() => profile?.columns ?? [], [profile?.columns]);
  const target = suggestionData?.target_column ?? null;
  const versions = useMemo(() => {
    const dataset = datasets?.items.find((item) => item.id === version?.dataset_id);
    return dataset?.versions ?? [];
  }, [datasets?.items, version?.dataset_id]);

  useEffect(() => {
    setPreview(null);
  }, [operations]);

  function addSuggestion(suggestion: CleaningSuggestion) {
    const exists = operations.some(
      (item) => item.type === suggestion.type && item.column === suggestion.column,
    );
    if (exists) {
      toast.info("That operation is already in the plan.");
      return;
    }
    setOperations((current) => [
      ...current,
      { type: suggestion.type, column: suggestion.column, params: suggestion.params },
    ]);
  }

  function addManualOperation() {
    const params: Record<string, unknown> = {};
    if (manualType === "fill_missing") {
      params.strategy = manualParam || "median";
    } else if (manualType === "clip_outliers") {
      params.multiplier = Number(manualParam) || 1.5;
    } else if (manualType === "cast_type") {
      params.dtype = manualParam || "numeric";
    }
    setOperations((current) => [
      ...current,
      { type: manualType, column: manualColumn || null, params },
    ]);
    setManualParam("");
  }

  function handlePreview() {
    if (!version || !operations.length) return;
    previewMutation.mutate(
      { dataset_version_id: version.id, operations },
      {
        onSuccess: (result) => setPreview(result),
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  }

  function handleApply() {
    if (!version || !operations.length || !preview) return;
    applyMutation.mutate(
      { dataset_version_id: version.id, operations, approved: true },
      {
        onSuccess: (result) => {
          toast.success(
            `Created version ${result.version.version_number} · ${formatNumber(result.version.row_count)} rows`,
          );
          setOperations([]);
          setPreview(null);
        },
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  }

  function handleUndo(runId: number) {
    if (
      !window.confirm(
        "Undo the latest cleaning run? A new dataset version will be created from the pre-cleaning data.",
      )
    ) {
      return;
    }
    undoMutation.mutate(runId, {
      onSuccess: (result) => {
        toast.success(`Restored as version ${result.version.version_number}`);
        setOperations([]);
        setPreview(null);
      },
      onError: (error) => toast.error(getApiErrorMessage(error)),
    });
  }

  function handleRestore(versionId: number, versionNumber: number) {
    if (
      !window.confirm(
        `Restore version ${versionNumber} as the current dataset? A new derived version will be created.`,
      )
    ) {
      return;
    }
    restoreMutation.mutate(versionId, {
      onSuccess: (result) => {
        toast.success(`Version ${versionNumber} restored as version ${result.version.version_number}`);
        setOperations([]);
        setPreview(null);
      },
      onError: (error) => toast.error(getApiErrorMessage(error)),
    });
  }

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!version || !profile) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={4}
          title={STAGE_META.cleaning.title}
          description={STAGE_META.cleaning.description}
          status={stage.status}
          icon={STAGE_META.cleaning.icon}
        />
        <EmptyState
          icon={Database}
          title="No dataset to clean"
          description="Upload and profile a dataset before planning cleaning operations."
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
        stageNumber={4}
        title={STAGE_META.cleaning.title}
        description={STAGE_META.cleaning.description}
        status={stage.status}
        icon={STAGE_META.cleaning.icon}
        actions={
          <Badge variant="outline">
            v{version.version_number} · {formatNumber(profile.shape.rows)} rows
          </Badge>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Suggested operations</CardTitle>
              <Badge variant="secondary">{suggestionData?.suggestions.length ?? 0}</Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              {suggestionData?.suggestions.length ? (
                suggestionData.suggestions.map((suggestion, index) => (
                  <div
                    key={`${suggestion.type}-${suggestion.column}-${index}`}
                    className="flex items-start gap-3 rounded-xl border p-3"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{operationLabel(suggestion)}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{suggestion.reason}</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => addSuggestion(suggestion)}>
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>
                ))
              ) : (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  No automatic cleaning suggestions. Add an operation manually below.
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Add a manual operation</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <Select value={manualType} onChange={(event) => setManualType(event.target.value)}>
                {OPERATION_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {titleCase(option)}
                  </option>
                ))}
              </Select>
              <Select
                value={manualColumn}
                onChange={(event) => setManualColumn(event.target.value)}
              >
                <option value="">All columns</option>
                {columns.map((column) => (
                  <option key={column.name} value={column.name}>
                    {column.name}
                    {column.name === target ? " (target)" : ""}
                  </option>
                ))}
              </Select>
              <Input
                value={manualParam}
                onChange={(event) => setManualParam(event.target.value)}
                placeholder={
                  manualType === "fill_missing"
                    ? "median, mean, mode"
                    : manualType === "clip_outliers"
                      ? "1.5"
                      : manualType === "cast_type"
                        ? "numeric, datetime, string"
                        : "optional"
                }
              />
              <Button variant="outline" onClick={addManualOperation}>
                <Plus />
                Add
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Cleaning plan</CardTitle>
              <Badge variant="outline">{operations.length} operations</Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              {operations.length ? (
                operations.map((operation, index) => (
                  <div
                    key={`${operation.type}-${operation.column}-${index}`}
                    className="flex items-center gap-3 rounded-xl border bg-muted/20 p-3"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{operationLabel(operation)}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {Object.keys(operation.params).length
                          ? JSON.stringify(operation.params)
                          : "Default parameters"}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setOperations((current) => current.filter((_, item) => item !== index))
                      }
                      aria-label="Remove operation"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Add suggested or manual operations to build a reversible, versioned cleaning plan.
                </p>
              )}
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={handlePreview}
              disabled={!operations.length || previewMutation.isPending}
            >
              {previewMutation.isPending ? <Loader2 className="animate-spin" /> : <Scissors />}
              Preview changes
            </Button>
            <Button
              onClick={handleApply}
              disabled={!preview || applyMutation.isPending}
            >
              {applyMutation.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
              Apply and create version
            </Button>
          </div>
        </div>

        <div className="space-y-6">
          {preview ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>Preview impact</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      {
                        label: "Rows",
                        before: preview.shape_before.rows,
                        after: preview.shape_after.rows,
                      },
                      {
                        label: "Columns",
                        before: preview.shape_before.columns,
                        after: preview.shape_after.columns,
                      },
                      {
                        label: "Missing cells",
                        before: preview.missing_before,
                        after: preview.missing_after,
                      },
                    ].map((item) => (
                      <div key={item.label} className="rounded-xl border bg-muted/20 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          {item.label}
                        </p>
                        <p className="mt-1 text-lg font-semibold tabular-nums">
                          {formatNumber(item.before)}
                          <span className="mx-1 text-muted-foreground">→</span>
                          {formatNumber(item.after)}
                        </p>
                      </div>
                    ))}
                  </div>
                  <WarningList warnings={preview.warnings} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Operation results</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {preview.operations.map((item) => (
                    <div key={item.sequence} className="rounded-xl border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">
                          {item.sequence + 1}. {operationLabel(item)}
                        </p>
                        <Badge variant={item.rows_affected ? "success" : "secondary"}>
                          {formatNumber(item.rows_affected)} affected
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatNumber(item.rows_before)} → {formatNumber(item.rows_after)} rows ·{" "}
                        {item.columns_before} → {item.columns_after} columns
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Sample after cleaning</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/50">
                      <tr>
                        {Object.keys(preview.sample_after[0] ?? {}).map((column) => (
                          <th key={column} className="whitespace-nowrap px-2 py-2 font-medium">
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.sample_after.map((row, index) => (
                        <tr key={index} className="border-t">
                          {Object.keys(preview.sample_after[0] ?? {}).map((column) => (
                            <td
                              key={column}
                              className="max-w-[180px] truncate px-2 py-2 text-muted-foreground"
                            >
                              {row[column] === null || row[column] === undefined
                                ? "—"
                                : String(row[column])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Preview required</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Every operation is applied to a copy of the current dataset version. Preview
                  before applying so you can verify row, column, and missing-value impact.
                </p>
                <p>
                  Raw data is never overwritten. Applying the plan creates a new derived version
                  with lineage back to version {version.version_number}.
                </p>
                {target ? (
                  <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs">
                    Target column <span className="font-medium text-foreground">{target}</span> is
                    protected and cannot be dropped.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <History className="h-4 w-4" />
              Cleaning history
            </CardTitle>
            <Badge variant="secondary">{cleaningHistory?.items.length ?? 0}</Badge>
          </CardHeader>
          <CardContent className="space-y-2">
            {cleaningHistory?.items.length ? (
              cleaningHistory.items.map((item) => (
                <div key={item.run_id} className="rounded-xl border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">
                        {HISTORY_KIND_LABEL[item.kind]} · run {item.run_number}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.input_version
                          ? `v${item.input_version.version_number}`
                          : "No input"}{" "}
                        →{" "}
                        {item.output_version
                          ? `v${item.output_version.version_number}`
                          : "No output"}{" "}
                        · {formatRelative(item.created_at)}
                      </p>
                    </div>
                    {item.undoable ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleUndo(item.run_id)}
                        disabled={undoMutation.isPending}
                      >
                        {undoMutation.isPending ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Undo2 className="h-3.5 w-3.5" />
                        )}
                        Undo
                      </Button>
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {item.operations.length ? (
                      item.operations.map((operation) => (
                        <Badge key={operation.id} variant="outline">
                          {titleCase(operation.type)}
                          {operation.column ? ` · ${operation.column}` : ""}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        No operations recorded.
                      </span>
                    )}
                  </div>
                  {item.operations.length ? (
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      {formatNumber(item.rows_affected)} values affected
                    </p>
                  ) : null}
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No cleaning runs yet. Applied plans will appear here with undo support.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4" />
              Version history
            </CardTitle>
            <Badge variant="secondary">{versions.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-2">
            {versions.length ? (
              versions.map((datasetVersion) => {
                const current = datasetVersion.id === version.id;
                const parent = versions.find(
                  (candidate) => candidate.id === datasetVersion.parent_version_id,
                );
                return (
                  <div key={datasetVersion.id} className="rounded-xl border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">
                          Version {datasetVersion.version_number} ·{" "}
                          {datasetVersion.original_filename}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatNumber(datasetVersion.row_count)} rows ·{" "}
                          {formatNumber(datasetVersion.column_count)} columns ·{" "}
                          {formatRelative(datasetVersion.created_at)}
                        </p>
                        {parent ? (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Derived from version {parent.version_number}
                          </p>
                        ) : (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Original upload
                          </p>
                        )}
                      </div>
                      {current ? (
                        <Badge variant="success">Current</Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleRestore(
                              datasetVersion.id,
                              datasetVersion.version_number,
                            )
                          }
                          disabled={restoreMutation.isPending}
                        >
                          {restoreMutation.isPending ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          Restore
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No dataset versions available.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {stage.status === "completed" ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/features`}>
              Continue to features
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
