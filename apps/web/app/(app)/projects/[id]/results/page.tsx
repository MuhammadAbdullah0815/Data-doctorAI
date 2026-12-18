"use client";

import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileJson,
  FlaskConical,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { PlotlyChart } from "@/components/charts/plotly-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjectResults } from "@/hooks/use-ml";
import type { ArtifactExport, ProjectExports } from "@/lib/types";
import { formatBytes, formatDate, formatNumber, titleCase } from "@/lib/utils";

function metricDisplay(value: number) {
  if (Math.abs(value) < 1 && value !== 0) return value.toFixed(4);
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 4 });
}

function ExportRow({
  label,
  detail,
  downloadUrl,
}: {
  label: string;
  detail: string;
  downloadUrl: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{label}</p>
        <p className="text-[11px] text-muted-foreground">{detail}</p>
      </div>
      <Button asChild variant="outline" size="sm">
        <a href={downloadUrl}>
          <Download className="h-3.5 w-3.5" />
          Download
        </a>
      </Button>
    </div>
  );
}

function artifactRow(label: string, artifact: ArtifactExport | null) {
  if (!artifact) return null;
  return (
    <ExportRow
      key={label}
      label={`${label} · ${artifact.filename}`}
      detail={`${formatBytes(artifact.size)} · ${formatDate(artifact.created_at)}`}
      downloadUrl={artifact.download_url}
    />
  );
}

function ExportList({ exports }: { exports: ProjectExports }) {
  return (
    <div className="space-y-2">
      {exports.dataset ? (
        <ExportRow
          label={`Dataset · ${exports.dataset.filename}`}
          detail={`${formatNumber(exports.dataset.rows)} rows · ${exports.dataset.columns} columns`}
          downloadUrl={exports.dataset.download_url}
        />
      ) : null}
      {artifactRow("Model artifact", exports.model)}
      {artifactRow("Validation predictions", exports.validation_predictions)}
      {artifactRow("Test predictions", exports.test_predictions)}
    </div>
  );
}

export default function ProjectResultsPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const { data: results, isLoading } = useProjectResults(projectId);

  if (isLoading || !results) {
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

  if (!results.training_runs.length) {
    return (
      <EmptyState
        icon={FlaskConical}
        title="No model results yet"
        description="Train and validate a model to populate the results center with metrics, predictions, reports, and downloadable artifacts."
        action={
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/training`}>
              Go to training
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />
    );
  }

  const finalResult = results.final_validation;
  const selected = results.selected_experiment;
  const exportCount = [
    results.exports.dataset,
    results.exports.model,
    results.exports.validation_predictions,
    results.exports.test_predictions,
  ].filter(Boolean).length;
  const importance = finalResult?.feature_importance ?? [];
  const maxImportance = importance.length
    ? Math.max(...importance.map((item) => item.importance))
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Results center</h1>
            {finalResult ? (
              <Badge variant="success">
                <Trophy className="h-3 w-3" />
                Final validation complete
              </Badge>
            ) : (
              <Badge variant="warning">Final validation not run</Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Review final metrics, compare experiments, and download every generated artifact.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/projects/${projectId}/workspace/final_validation`}>
              Final validation
            </Link>
          </Button>
          <Button asChild>
            <Link href={`/projects/${projectId}`}>
              Project overview
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Dataset</p>
          <p className="mt-2 truncate text-sm font-semibold">
            {results.dataset?.filename ?? "—"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            v{results.dataset?.version_number ?? "—"} · {formatNumber(results.dataset?.rows)} rows
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Model</p>
          <p className="mt-2 truncate text-sm font-semibold">
            {selected?.name ?? "No experiment selected"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {selected ? titleCase(selected.algorithm_key) : "Select in model selection"}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Test rows</p>
          <p className="mt-2 text-sm font-semibold">
            {formatNumber(finalResult?.test_rows ?? results.split?.counts.test)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {results.split ? `${titleCase(results.split.method)} split` : "No split"}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Exports</p>
          <p className="mt-2 text-sm font-semibold">{exportCount} available</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {results.reports.length} reports generated
          </p>
        </div>
      </div>

      {finalResult ? (
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Locked test metrics</CardTitle>
              <Badge variant={finalResult.test_reused ? "warning" : "success"}>
                <CheckCircle2 className="h-3 w-3" />
                {finalResult.test_reused ? "Test reused" : "Held-out test"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Object.entries(finalResult.metrics).map(([name, value]) => (
                  <div key={name} className="rounded-xl border bg-muted/20 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {titleCase(name)}
                    </p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">
                      {metricDisplay(Number(value))}
                    </p>
                    {finalResult.primary_metric.name === name ? (
                      <p className="mt-1 text-[10px] font-medium text-primary">Primary metric</p>
                    ) : null}
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Training run #{finalResult.training_run_id} · {formatNumber(finalResult.test_rows)}{" "}
                test rows
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            {Object.entries(finalResult.figures).map(([name, figure]) => (
              <Card key={name}>
                <CardHeader>
                  <CardTitle className="text-base">{titleCase(name)}</CardTitle>
                </CardHeader>
                <CardContent>
                  <PlotlyChart figure={figure} height={360} />
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <p className="font-medium">Final validation has not been run</p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Run final validation to evaluate the selected model once on the locked test split.
              </p>
            </div>
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/final_validation`}>
                Run final validation
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Downloads</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ExportList exports={results.exports} />
            <div className="space-y-2">
              {results.reports.map((report) => (
                <div
                  key={report.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
                >
                  <span className="rounded-lg bg-muted p-2">
                    <FileJson className="h-4 w-4 text-primary" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{report.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {report.filename} · {formatBytes(report.size)} ·{" "}
                      {formatDate(report.created_at)}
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
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Feature importance</CardTitle>
          </CardHeader>
          <CardContent>
            {importance.length ? (
              <div className="space-y-2">
                {importance.slice(0, 12).map((item) => (
                  <div key={item.feature} className="flex items-center gap-3 text-xs">
                    <span className="w-44 truncate text-muted-foreground">{item.feature}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary/70"
                        style={{
                          width: `${maxImportance ? (item.importance / maxImportance) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <span className="w-16 text-right tabular-nums">
                      {item.importance.toFixed(4)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No feature importance is available for this model.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Experiment comparison</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {results.comparison.length ? (
            <table className="w-full text-left text-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th className="px-2 py-2 font-medium">Experiment</th>
                  <th className="px-2 py-2 font-medium">Algorithm</th>
                  <th className="px-2 py-2 font-medium">Primary metric</th>
                  <th className="px-2 py-2 font-medium">Metrics</th>
                </tr>
              </thead>
              <tbody>
                {results.comparison.map((item) => (
                  <tr key={`${item.experiment_id}-${item.algorithm_key}`} className="border-b last:border-0">
                    <td className="px-2 py-2 font-medium">{item.name ?? "—"}</td>
                    <td className="px-2 py-2 text-muted-foreground">
                      {item.algorithm_key ? titleCase(item.algorithm_key) : "—"}
                    </td>
                    <td className="px-2 py-2 tabular-nums">
                      {item.primary_metric.value !== null &&
                      item.primary_metric.value !== undefined
                        ? `${item.primary_metric.name ?? "score"}: ${metricDisplay(
                            Number(item.primary_metric.value),
                          )}`
                        : "—"}
                    </td>
                    <td className="px-2 py-2 text-muted-foreground">
                      {Object.entries(item.metrics)
                        .map(([name, value]) => `${name}=${metricDisplay(Number(value))}`)
                        .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No completed training runs to compare yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
