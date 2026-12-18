"use client";

import {
  BarChart3,
  Database,
  Download,
  FileWarning,
  Hash,
  Sparkles,
  Table2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { toast } from "sonner";

import {
  classDistributionChart,
  correlationHeatmap,
  missingValuesChart,
  topValuesChart,
} from "@/lib/charts";
import { PlotlyChart } from "@/components/charts/plotly-chart";
import { TargetConfirm } from "@/components/datasets/target-confirm";
import { WarningList } from "@/components/datasets/warning-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLatestDataset } from "@/hooks/use-datasets";
import { useCompleteEda, useGenerateEdaReport, useReports } from "@/hooks/use-ml";
import { useProject } from "@/hooks/use-projects";
import { getApiErrorMessage } from "@/lib/api";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { formatBytes, formatNumber } from "@/lib/utils";

import { StageHeader } from "../stage-header";

export function EdaStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: latest, isLoading } = useLatestDataset(projectId);
  const { data: project } = useProject(projectId);
  const { data: reports } = useReports(projectId);
  const completeEda = useCompleteEda(projectId);
  const generateReport = useGenerateEdaReport(projectId);
  const router = useRouter();
  const version = latest?.version ?? null;
  const profile = latest?.profile ?? null;
  const edaReports =
    reports?.items.filter((report) => report.stage_key === "eda") ?? [];

  const missingFigure = useMemo(
    () => (profile ? missingValuesChart(profile.columns) : null),
    [profile],
  );
  const classFigure = useMemo(
    () => (profile ? classDistributionChart(profile.class_distribution) : null),
    [profile],
  );
  const heatmap = useMemo(
    () => (profile ? correlationHeatmap(profile.correlations) : null),
    [profile],
  );

  const numericColumns = useMemo(
    () => profile?.columns.filter((column) => column.semantic_type === "numeric") ?? [],
    [profile],
  );
  const categoricalColumns = useMemo(
    () =>
      profile?.columns.filter((column) =>
        ["categorical", "boolean", "text"].includes(column.semantic_type),
      ) ?? [],
    [profile],
  );
  const highMissing = profile?.columns.filter((column) => column.stats.missing_pct >= 40) ?? [];

  function handleContinue() {
    const destination = `/projects/${projectId}/workspace/cleaning`;
    if (stage.status === "completed") {
      router.push(destination);
      return;
    }
    completeEda.mutate(version?.id, {
      onSuccess: () => {
        toast.success("Exploratory analysis marked as reviewed");
        router.push(destination);
      },
      onError: (error) => toast.error(getApiErrorMessage(error)),
    });
  }

  function handleExportReport() {
    generateReport.mutate(version?.id, {
      onSuccess: (result) => {
        toast.success(`EDA report generated (${result.reports.length} files)`);
      },
      onError: (error) => toast.error(getApiErrorMessage(error)),
    });
  }

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!version || !profile) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={3}
          title={STAGE_META.eda.title}
          description={STAGE_META.eda.description}
          status={stage.status}
          icon={STAGE_META.eda.icon}
        />
        <EmptyState
          icon={Database}
          title="No dataset to explore"
          description="Upload and profile a dataset before running exploratory analysis."
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/upload`}>
                <Upload className="h-4 w-4" />
                Upload a dataset
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={3}
        title={STAGE_META.eda.title}
        description={STAGE_META.eda.description}
        status={stage.status}
        icon={STAGE_META.eda.icon}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={`/projects/${projectId}/datasets/${version.id}`}>
                <Table2 className="h-4 w-4" />
                Data explorer
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportReport}
              disabled={generateReport.isPending}
            >
              <Download className="h-4 w-4" />
              {generateReport.isPending ? "Exporting..." : "Export EDA report"}
            </Button>
            {stage.status !== "completed" ? (
              <Button
                size="sm"
                onClick={handleContinue}
                disabled={completeEda.isPending}
              >
                <Sparkles className="h-4 w-4" />
                Mark reviewed
              </Button>
            ) : null}
          </>
        }
      />

      {edaReports.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">EDA exports</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {edaReports.map((report) => (
              <div
                key={report.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{report.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {report.filename} · {formatBytes(report.size)}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={report.download_url}>
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Rows", value: formatNumber(profile.shape.rows), icon: Database },
          { label: "Columns", value: formatNumber(profile.shape.columns), icon: Table2 },
          {
            label: "Missing cells",
            value: formatNumber(profile.missing_cells),
            icon: FileWarning,
          },
          {
            label: "Duplicate rows",
            value: formatNumber(profile.duplicate_rows),
            icon: FileWarning,
          },
          { label: "Memory", value: formatBytes(profile.memory_bytes), icon: Hash },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border bg-card p-4 shadow-sm">
            <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              <item.icon className="h-3 w-3" />
              {item.label}
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{item.value}</p>
          </div>
        ))}
      </div>

      <Tabs defaultValue="overview">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="columns">Columns ({profile.columns.length})</TabsTrigger>
          <TabsTrigger value="correlations">Correlations</TabsTrigger>
          <TabsTrigger value="target">Target</TabsTrigger>
          <TabsTrigger value="quality">Quality ({profile.warnings.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Missing values by column</CardTitle>
              </CardHeader>
              <CardContent>
                {missingFigure && missingFigure.data[0] && (missingFigure.data[0] as { y: string[] }).y.length ? (
                  <PlotlyChart figure={missingFigure} height={320} />
                ) : (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    No missing values detected.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Target distribution</CardTitle>
              </CardHeader>
              <CardContent>
                {classFigure ? (
                  <PlotlyChart figure={classFigure} height={320} />
                ) : (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    Confirm a low-cardinality target to see its class distribution.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {numericColumns.length ? (
            <Card>
              <CardHeader>
                <CardTitle>Numeric summary</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      {["Column", "Missing", "Unique", "Mean", "Median", "Std", "Min", "Max", "Skew"].map(
                        (heading) => (
                          <th key={heading} className="whitespace-nowrap px-2 py-2 font-medium">
                            {heading}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {numericColumns.map((column) => (
                      <tr key={column.name} className="border-b last:border-0">
                        <td className="whitespace-nowrap px-2 py-2 font-medium">{column.name}</td>
                        <td className="px-2 py-2 text-muted-foreground">
                          {column.stats.missing_pct}%
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">{column.stats.unique}</td>
                        {[
                          column.stats.mean,
                          column.stats.median,
                          column.stats.std,
                          column.stats.min,
                          column.stats.max,
                          column.stats.skew,
                        ].map((value, index) => (
                          <td key={index} className="px-2 py-2 tabular-nums text-muted-foreground">
                            {value === null || value === undefined
                              ? "—"
                              : Number(value).toLocaleString(undefined, {
                                  maximumFractionDigits: 3,
                                })}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ) : null}

          {categoricalColumns.length ? (
            <div className="grid gap-6 xl:grid-cols-2">
              {categoricalColumns.slice(0, 4).map((column) => (
                <Card key={column.name}>
                  <CardHeader className="flex-row items-center justify-between">
                    <CardTitle className="text-base">{column.name}</CardTitle>
                    <Badge variant="outline">{column.stats.unique} unique</Badge>
                  </CardHeader>
                  <CardContent>
                    {column.stats.top_values.length ? (
                      <PlotlyChart figure={topValuesChart(column)} height={260} />
                    ) : (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        No value counts available.
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="columns">
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    {["Column", "Dtype", "Semantic", "Nullable", "Missing", "Unique", "Samples"].map(
                      (heading) => (
                        <th key={heading} className="whitespace-nowrap px-4 py-3 font-medium">
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {profile.columns.map((column) => (
                    <tr key={column.name} className="border-t">
                      <td className="whitespace-nowrap px-4 py-3 font-medium">{column.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{column.dtype}</td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary">{column.semantic_type}</Badge>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {column.nullable ? "Yes" : "No"}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {column.stats.missing_pct}%
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {column.stats.unique}
                      </td>
                      <td className="max-w-[320px] truncate px-4 py-3 text-muted-foreground">
                        {column.stats.samples.join(", ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="correlations" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Pearson correlation heatmap</CardTitle>
            </CardHeader>
            <CardContent>
              {heatmap ? (
                <PlotlyChart figure={heatmap} height={520} />
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  At least two numeric columns are required for correlations.
                </p>
              )}
            </CardContent>
          </Card>
          {Object.keys(profile.correlations).length ? (
            <Card>
              <CardHeader>
                <CardTitle>Strongest relationships</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {Object.entries(profile.correlations)
                    .flatMap(([row, values]) =>
                      Object.entries(values)
                        .filter(([column]) => column > row)
                        .map(([column, value]) => ({
                          pair: `${row} × ${column}`,
                          value: value === null ? 0 : Number(value),
                        })),
                    )
                    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
                    .slice(0, 10)
                    .map((item) => (
                      <div
                        key={item.pair}
                        className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                      >
                        <span>{item.pair}</span>
                        <span className="font-medium tabular-nums">
                          {item.value.toFixed(3)}
                        </span>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="target" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Target confirmation</CardTitle>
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
          {profile.target_suggestions.length ? (
            <Card>
              <CardHeader>
                <CardTitle>Suggested target columns</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {profile.target_suggestions.map((suggestion) => (
                  <div
                    key={suggestion.column}
                    className="flex items-start gap-3 rounded-xl border p-3"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm font-medium">{suggestion.column}</p>
                      <p className="text-xs text-muted-foreground">{suggestion.reason}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Suitable for: {suggestion.task_types.join(", ")}
                      </p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="quality" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Quality warnings</CardTitle>
            </CardHeader>
            <CardContent>
              <WarningList warnings={profile.warnings} />
            </CardContent>
          </Card>
          {highMissing.length ? (
            <Card>
              <CardHeader>
                <CardTitle>High-missingness columns</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {highMissing.map((column) => (
                  <div
                    key={column.name}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                  >
                    <span>{column.name}</span>
                    <Badge variant="warning">{column.stats.missing_pct}% missing</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>

      <div className="flex justify-end">
        <Button onClick={handleContinue} disabled={completeEda.isPending}>
          {completeEda.isPending ? "Saving..." : "Continue to cleaning"}
          <BarChart3 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
