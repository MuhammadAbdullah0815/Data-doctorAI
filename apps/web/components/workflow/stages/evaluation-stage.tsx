"use client";

import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  FlaskConical,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { PlotlyChart } from "@/components/charts/plotly-chart";
import { WarningList } from "@/components/datasets/warning-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTrainingRun, useTrainingRuns } from "@/hooks/use-ml";
import { STAGE_META } from "@/lib/stages";
import type { Warning, WorkflowStage } from "@/lib/types";
import { formatDate, formatNumber, titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

function metricDisplay(value: number) {
  if (Math.abs(value) < 1 && value !== 0) return value.toFixed(4);
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 4 });
}

export function EvaluationStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: runsData, isLoading } = useTrainingRuns(projectId);
  const [runId, setRunId] = useState("");
  const runs = useMemo(
    () => (runsData?.items ?? []).filter((run) => run.status === "completed"),
    [runsData?.items],
  );
  const { data: run, isLoading: runLoading } = useTrainingRun(
    projectId,
    runId || null,
  );

  useEffect(() => {
    if (runId || !runs.length) return;
    setRunId(String(runs[0].id));
  }, [runId, runs]);

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!runs.length) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={9}
          title={STAGE_META.evaluation.title}
          description={STAGE_META.evaluation.description}
          status={stage.status}
          icon={STAGE_META.evaluation.icon}
        />
        <EmptyState
          icon={Database}
          title="No validation results yet"
          description="Train a model to generate validation metrics and diagnostic plots."
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/training`}>Go to training</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={9}
        title={STAGE_META.evaluation.title}
        description={STAGE_META.evaluation.description}
        status={stage.status}
        icon={STAGE_META.evaluation.icon}
        actions={
          <Select
            value={runId}
            onChange={(event) => setRunId(event.target.value)}
            className="w-64"
          >
            {runs.map((item) => (
              <option key={item.id} value={item.id}>
                #{item.id} · {item.experiment_name ?? item.algorithm_key}
              </option>
            ))}
          </Select>
        }
      />

      {runLoading || !run ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
            <span className="rounded-xl bg-primary/10 p-2">
              <FlaskConical className="h-4 w-4 text-primary" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {run.experiment_name ?? `Experiment ${run.experiment_id}`}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {titleCase(run.algorithm_key ?? "")} · seed {run.seed} · finished{" "}
                {formatDate(run.finished_at)}
              </p>
            </div>
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              Validation
            </Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(run.metrics).map(([name, value]) => (
              <div key={name} className="rounded-2xl border bg-card p-4 shadow-sm">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  {titleCase(name)}
                </p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">
                  {metricDisplay(Number(value))}
                </p>
                {run.primary_metric.name === name ? (
                  <p className="mt-1 text-[10px] font-medium text-primary">Primary metric</p>
                ) : null}
              </div>
            ))}
          </div>

          <Tabs defaultValue="figures">
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="figures">
                <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
                Figures ({Object.keys(run.figures).length})
              </TabsTrigger>
              <TabsTrigger value="report">Class report</TabsTrigger>
              <TabsTrigger value="importance">
                Feature importance ({run.feature_importance.length})
              </TabsTrigger>
              <TabsTrigger value="warnings">Warnings ({run.warnings.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="figures">
              <div className="grid gap-6 xl:grid-cols-2">
                {Object.entries(run.figures).map(([name, figure]) => (
                  <Card key={name}>
                    <CardHeader>
                      <CardTitle className="text-base">{titleCase(name)}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <PlotlyChart figure={figure} height={360} />
                    </CardContent>
                  </Card>
                ))}
                {!Object.keys(run.figures).length ? (
                  <Card className="xl:col-span-2">
                    <CardContent className="py-12 text-center text-sm text-muted-foreground">
                      No diagnostic figures are available for this model type.
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            </TabsContent>

            <TabsContent value="report">
              <Card>
                <CardHeader>
                  <CardTitle>Classification report</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  {run.classification_report.length ? (
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground">
                        <tr className="border-b">
                          {["Label", "Precision", "Recall", "F1", "Support"].map((heading) => (
                            <th key={heading} className="px-3 py-2 font-medium">
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {run.classification_report.map((row, index) => (
                          <tr key={index} className="border-b last:border-0">
                            <td className="px-3 py-2 font-medium">
                              {String(row.label ?? "")}
                            </td>
                            <td className="px-3 py-2 tabular-nums">
                              {row.precision === null || row.precision === undefined
                                ? "—"
                                : Number(row.precision).toFixed(3)}
                            </td>
                            <td className="px-3 py-2 tabular-nums">
                              {row.recall === null || row.recall === undefined
                                ? "—"
                                : Number(row.recall).toFixed(3)}
                            </td>
                            <td className="px-3 py-2 tabular-nums">
                              {row.f1 === null || row.f1 === undefined
                                ? "—"
                                : Number(row.f1).toFixed(3)}
                            </td>
                            <td className="px-3 py-2 tabular-nums">{row.support ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="py-10 text-center text-sm text-muted-foreground">
                      A classification report is only available for classification models.
                    </p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="importance">
              <Card>
                <CardHeader>
                  <CardTitle>Most influential features</CardTitle>
                </CardHeader>
                <CardContent>
                  {run.feature_importance.length ? (
                    <div className="space-y-2">
                      {run.feature_importance.map((item) => {
                        const max = Math.max(
                          ...run.feature_importance.map((feature) => feature.importance),
                        );
                        return (
                          <div key={item.feature} className="flex items-center gap-3 text-xs">
                            <span className="w-48 truncate text-muted-foreground">
                              {item.feature}
                            </span>
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full bg-primary/70"
                                style={{
                                  width: `${max ? (item.importance / max) * 100 : 0}%`,
                                }}
                              />
                            </div>
                            <span className="w-16 text-right tabular-nums">
                              {item.importance.toFixed(4)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="py-10 text-center text-sm text-muted-foreground">
                      This model does not expose feature importance.
                    </p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="warnings">
              <Card>
                <CardHeader>
                  <CardTitle>Evaluation warnings</CardTitle>
                </CardHeader>
                <CardContent>
                  <WarningList
                    warnings={run.warnings.map((message, index) => ({
                      code: `evaluation_warning_${index + 1}`,
                      severity: "warning",
                      message,
                    })) as Warning[]}
                  />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Classes
              </p>
              <p className="mt-1 text-sm font-medium">{run.classes.length || "—"}</p>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Features
              </p>
              <p className="mt-1 text-sm font-medium">
                {formatNumber(run.feature_importance.length)}
              </p>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Model artifact
              </p>
              <p className="mt-1 truncate text-sm font-medium">
                {run.model_path ? "Saved" : "Unavailable"}
              </p>
            </div>
          </div>
        </>
      )}

      {stage.status === "completed" ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/tuning`}>
              Continue to tuning
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
