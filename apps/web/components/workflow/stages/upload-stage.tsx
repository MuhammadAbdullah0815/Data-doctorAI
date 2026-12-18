"use client";

import {
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Rows3,
  Table2,
  UploadCloud,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { TargetConfirm } from "@/components/datasets/target-confirm";
import { WarningList } from "@/components/datasets/warning-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useLatestDataset,
  usePreview,
  useProjectDatasets,
  useUploadDataset,
} from "@/hooks/use-datasets";
import { useProject } from "@/hooks/use-projects";
import { downloadUrl, getApiErrorMessage } from "@/lib/api";
import type { UploadProgress } from "@/lib/api";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { cn, formatBytes, formatDate, formatNumber } from "@/lib/utils";

import { StageHeader } from "../stage-header";

export function UploadStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: project } = useProject(projectId);
  const { data: latest, isLoading } = useLatestDataset(projectId);
  const { data: datasets } = useProjectDatasets(projectId);
  const upload = useUploadDataset(projectId);
  const [file, setFile] = useState<File | null>(null);
  const [datasetId, setDatasetId] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const version = latest?.version ?? null;
  const profile = latest?.profile ?? null;
  const preview = usePreview(projectId, version?.id ?? 0, {
    page: 1,
    page_size: 8,
  });

  const allVersions = datasets?.items.flatMap((dataset) =>
    dataset.versions.map((item) => ({ ...item, datasetName: dataset.name })),
  ) ?? [];

  function pickFile(selected: File | null) {
    if (!selected || upload.isPending) return;
    const suffix = selected.name.split(".").pop()?.toLowerCase();
    if (!suffix || !["csv", "xlsx", "xls"].includes(suffix)) {
      toast.error("Choose a CSV or Excel file.");
      return;
    }
    if (selected.size > 100 * 1024 * 1024) {
      toast.error("File is larger than the 100 MB limit.");
      return;
    }
    setFile(selected);
    setUploadProgress(null);
  }

  async function handleUpload() {
    if (!file) return;
    setUploadProgress({ loaded: 0, total: file.size, percent: 0 });
    upload.mutate(
      {
        file,
        datasetId: datasetId ? Number(datasetId) : undefined,
        onProgress: setUploadProgress,
      },
      {
        onSuccess: (result) => {
          toast.success(
            `Uploaded ${result.version.original_filename} · ${formatNumber(result.version.row_count)} rows`,
          );
          setFile(null);
          setDatasetId("");
          setUploadProgress(null);
          if (inputRef.current) inputRef.current.value = "";
        },
        onError: (error) => {
          setUploadProgress(null);
          toast.error(getApiErrorMessage(error));
        },
      },
    );
  }

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={2}
        title={STAGE_META.upload.title}
        description={STAGE_META.upload.description}
        status={stage.status}
        icon={STAGE_META.upload.icon}
        actions={
          version ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/projects/${projectId}/datasets/${version.id}`}>
                <Table2 className="h-4 w-4" />
                Open data explorer
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Upload a dataset</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  pickFile(event.dataTransfer.files?.[0] ?? null);
                }}
                onClick={() => {
                  if (!upload.isPending) inputRef.current?.click();
                }}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
                  upload.isPending && "cursor-wait opacity-60",
                  dragging
                    ? "border-primary bg-primary/5"
                    : "border-border bg-muted/20 hover:border-primary/40 hover:bg-muted/40",
                )}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  disabled={upload.isPending}
                  onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                />
                <span className="rounded-2xl bg-card p-3 shadow-sm">
                  <UploadCloud className="h-6 w-6 text-primary" />
                </span>
                <p className="mt-3 text-sm font-medium">
                  Drop a CSV or Excel file, or click to browse
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Up to 100 MB, 200,000 rows, 300 columns. Raw files stay immutable.
                </p>
              </div>

              {file ? (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-3">
                  <FileSpreadsheet className="h-5 w-5 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setFile(null)}
                    disabled={upload.isPending}
                  >
                    Remove
                  </Button>
                </div>
              ) : null}

              {uploadProgress ? (
                <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-medium">
                      {uploadProgress.percent < 100 ? (
                        <FileUp className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                      )}
                      {uploadProgress.percent < 100
                        ? `Uploading ${file?.name ?? "file"}...`
                        : "Upload complete. Validating and profiling..."}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {uploadProgress.percent}%
                    </span>
                  </div>
                  <Progress value={uploadProgress.percent} />
                  <p className="text-[11px] text-muted-foreground">
                    {formatBytes(uploadProgress.loaded)} of {formatBytes(uploadProgress.total)} sent
                  </p>
                </div>
              ) : null}

              {allVersions.length ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Add as a new version of an existing dataset
                  </p>
                  <Select
                    value={datasetId}
                    onChange={(event) => setDatasetId(event.target.value)}
                    disabled={upload.isPending}
                  >
                    <option value="">Create a new dataset family</option>
                    {datasets?.items.map((dataset) => (
                      <option key={dataset.id} value={dataset.id}>
                        {dataset.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <Button
                onClick={handleUpload}
                disabled={!file || upload.isPending}
                className="w-full sm:w-auto"
              >
                {upload.isPending ? <Loader2 className="animate-spin" /> : <FileUp />}
                {upload.isPending
                  ? uploadProgress && uploadProgress.percent < 100
                    ? "Uploading..."
                    : "Validating and profiling..."
                  : "Upload and profile"}
              </Button>
            </CardContent>
          </Card>

          {isLoading ? (
            <Skeleton className="h-72 w-full" />
          ) : version && profile ? (
            <>
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle>Current dataset</CardTitle>
                  <Badge variant="success">
                    <CheckCircle2 className="h-3 w-3" />
                    Validated
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <FileSpreadsheet className="h-4 w-4 text-primary" />
                      {version.original_filename}
                    </p>
                    <Badge variant="outline">Version {version.version_number}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(version.created_at)}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-4">
                    {[
                      { label: "Rows", value: formatNumber(version.rows), icon: Rows3 },
                      { label: "Columns", value: formatNumber(version.columns), icon: Table2 },
                      { label: "File size", value: formatBytes(version.file_size), icon: Database },
                      {
                        label: "Missing cells",
                        value: formatNumber(profile.missing_cells),
                        icon: FileSpreadsheet,
                      },
                    ].map((item) => (
                      <div key={item.label} className="rounded-xl border bg-muted/30 p-3">
                        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                          <item.icon className="h-3 w-3" />
                          {item.label}
                        </p>
                        <p className="mt-1 text-lg font-semibold tabular-nums">{item.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/projects/${projectId}/datasets/${version.id}`}>
                        <Table2 className="h-4 w-4" />
                        Preview rows
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <a href={downloadUrl(`/projects/${projectId}/datasets/versions/${version.id}/download`)}>
                        <Download className="h-4 w-4" />
                        Download raw file
                      </a>
                    </Button>
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/projects/${projectId}/workspace/eda`}>
                        Explore profile
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Confirm the target</CardTitle>
                </CardHeader>
                <CardContent>
                  <TargetConfirm
                    projectId={projectId}
                    versionId={version.id}
                    profile={profile}
                    taskType={project?.task_type ?? null}
                    currentTarget={project?.target_column ?? null}
                    currentPositiveLabel={project?.positive_label ?? null}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Data quality warnings</CardTitle>
                </CardHeader>
                <CardContent>
                  <WarningList warnings={profile.warnings} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>First rows</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/60">
                        <tr>
                          {(preview.data?.columns ?? profile.columns).map((column) => (
                            <th
                              key={column.name}
                              className="whitespace-nowrap px-3 py-2 font-medium"
                            >
                              {column.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {preview.isLoading ? (
                          <tr>
                            <td
                              colSpan={profile.columns.length}
                              className="px-3 py-8 text-center text-muted-foreground"
                            >
                              Loading rows...
                            </td>
                          </tr>
                        ) : (
                          preview.data?.rows.map((row, rowIndex) => (
                            <tr key={rowIndex} className="border-t">
                              {(preview.data?.columns ?? []).map((column) => (
                                <td
                                  key={column.name}
                                  className="max-w-[240px] truncate px-3 py-2 text-muted-foreground"
                                  title={String(row[column.name] ?? "")}
                                >
                                  {row[column.name] === null ||
                                  row[column.name] === undefined ||
                                  row[column.name] === ""
                                    ? "—"
                                    : String(row[column.name])}
                                </td>
                              ))}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center py-14 text-center">
                <span className="rounded-2xl bg-muted p-3">
                  <Database className="h-6 w-6 text-muted-foreground" />
                </span>
                <h3 className="mt-4 text-base font-semibold">No dataset uploaded yet</h3>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Upload a CSV or Excel file to generate a profile, confirm a target, and
                  continue to exploratory analysis.
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Version history</CardTitle>
            </CardHeader>
            <CardContent>
              {allVersions.length ? (
                <div className="space-y-2">
                  {allVersions.map((item) => (
                    <Link
                      key={item.id}
                      href={`/projects/${projectId}/datasets/${item.id}`}
                      className={cn(
                        "block rounded-xl border p-3 transition hover:border-primary/30 hover:bg-muted/40",
                        version?.id === item.id && "border-primary/30 bg-primary/5",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium">
                          {item.original_filename}
                        </p>
                        <Badge variant="outline">v{item.version_number}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.datasetName} · {formatNumber(item.row_count)} rows ·{" "}
                        {formatNumber(item.column_count)} columns
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatDate(item.created_at)}
                      </p>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Uploaded versions will be listed here.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Upload rules</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-5 text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">Formats:</span> CSV, XLSX, and
                XLS with encoding detection.
              </p>
              <p>
                <span className="font-medium text-foreground">Validation:</span> file
                signature, extension, row and column limits, duplicate headers, and parse
                errors.
              </p>
              <p>
                <span className="font-medium text-foreground">Immutability:</span> the raw
                upload is stored unchanged; cleaning creates a new version with lineage.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
