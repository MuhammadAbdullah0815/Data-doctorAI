"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  Loader2,
  LockKeyhole,
  Rocket,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { PlotlyChart } from "@/components/charts/plotly-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useJob,
  useProjectResults,
  useStartFinalValidation,
} from "@/hooks/use-ml";
import { getApiErrorMessage } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { formatDate, formatNumber, titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

function metricDisplay(value: number) {
  if (Math.abs(value) < 1 && value !== 0) return value.toFixed(4);
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 4 });
}

export function FinalValidationStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: results, isLoading } = useProjectResults(projectId);
  const startValidation = useStartFinalValidation(projectId);
  const queryClient = useQueryClient();

  const [confirmReuse, setConfirmReuse] = useState(false);
  const [jobId, setJobId] = useState<number | null>(null);
  const handledJob = useRef<number | null>(null);
  const { data: job } = useJob(jobId);

  const selected = results?.selected_experiment ?? null;
  const split = results?.split ?? null;
  const finalResult = results?.final_validation ?? null;
  const experiments = results?.experiments ?? [];
  const trainedExperiments = experiments.filter(
    (experiment) => experiment.latest_training_run,
  );

  useEffect(() => {
    if (!job || handledJob.current === job.id) return;
    if (job.status !== "completed" && job.status !== "failed") return;
    handledJob.current = job.id;
    queryClient.invalidateQueries({ queryKey: qk.project(projectId) });
    queryClient.invalidateQueries({ queryKey: qk.results(projectId) });
    queryClient.invalidateQueries({ queryKey: qk.reports(projectId) });
    queryClient.invalidateQueries({ queryKey: qk.experiments(projectId) });
    queryClient.invalidateQueries({ queryKey: qk.trainingRuns(projectId) });
    if (job.status === "completed") {
      toast.success("Final validation completed");
    } else {
      toast.error(job.error || "Final validation failed");
    }
  }, [job, projectId, queryClient]);

  function handleValidate() {
    if (!selected) {
      toast.error("Select an experiment first.");
      return;
    }
    startValidation.mutate(
      { experiment_id: selected.id, confirm_test_reuse: confirmReuse },
      {
        onSuccess: (result) => {
          setJobId(result.job_id);
          toast.success("Final validation job queued");
        },
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!results?.training_runs.length) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={11}
          title={STAGE_META.final_validation.title}
          description={STAGE_META.final_validation.description}
          status={stage.status}
          icon={STAGE_META.final_validation.icon}
        />
        <EmptyState
          icon={Database}
          title="No trained model available"
          description="Train and tune a model before running final validation on the locked test set."
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/training`}>Go to training</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const active =
    job && (job.status === "pending" || job.status === "queued" || job.status === "running");
  const testUsed = Boolean(split?.test_used_at);

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={11}
        title={STAGE_META.final_validation.title}
        description={STAGE_META.final_validation.description}
        status={stage.status}
        icon={STAGE_META.final_validation.icon}
        actions={
          <Badge variant={testUsed ? "warning" : "success"}>
            <LockKeyhole className="h-3 w-3" />
            {testUsed ? "Test used" : "Test locked"}
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Dataset</p>
          <p className="mt-2 truncate text-sm font-semibold">
            {results.dataset?.filename ?? "—"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            v{results.dataset?.version_number ?? "—"} ·{" "}
            {formatNumber(results.dataset?.rows)} rows
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Features</p>
          <p className="mt-2 text-sm font-semibold">
            {results.feature_config?.feature_count ?? "—"} included
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {results.feature_config?.ignored_count ?? 0} ignored
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Test rows</p>
          <p className="mt-2 text-sm font-semibold">
            {formatNumber(split?.counts.test ?? finalResult?.test_rows)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {split ? `${titleCase(split.method)} split` : "No split"}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Selected model
          </p>
          <p className="mt-2 truncate text-sm font-semibold">
            {selected?.name ?? "None selected"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {selected ? titleCase(selected.algorithm_key) : "Choose in model selection"}
          </p>
        </div>
      </div>

      {!finalResult ? (
        <Card>
          <CardHeader>
            <CardTitle>Run final validation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {selected ? (
              <div className="rounded-xl border bg-muted/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{selected.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {titleCase(selected.algorithm_key)} · latest completed training run
                    </p>
                  </div>
                  <Badge variant="success">
                    <CheckCircle2 className="h-3 w-3" />
                    Selected
                  </Badge>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div>
                  <p className="font-medium">No experiment is selected</p>
                  <p className="mt-0.5 text-muted-foreground">
                    Select an experiment in model selection before final validation.
                  </p>
                  <Button asChild variant="outline" size="sm" className="mt-3">
                    <Link href={`/projects/${projectId}/workspace/model_selection`}>
                      Choose a model
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            {trainedExperiments.length > 1 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Trained experiments</p>
                <div className="flex flex-wrap gap-2">
                  {trainedExperiments.map((experiment) => (
                    <Badge
                      key={experiment.id}
                      variant={experiment.is_selected ? "success" : "outline"}
                    >
                      {experiment.name}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            {testUsed ? (
              <div className="space-y-3 rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <div>
                    <p className="font-medium">The test set has already been used</p>
                    <p className="mt-0.5 text-muted-foreground">
                      Last used {formatDate(split?.test_used_at)}. Reusing it means the final
                      score is no longer an unbiased held-out estimate.
                    </p>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border"
                    checked={confirmReuse}
                    onChange={(event) => setConfirmReuse(event.target.checked)}
                  />
                  I understand and want to reuse the locked test set.
                </label>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={handleValidate}
                disabled={
                  !selected ||
                  startValidation.isPending ||
                  Boolean(active) ||
                  (testUsed && !confirmReuse)
                }
              >
                {startValidation.isPending || active ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Rocket />
                )}
                {active ? "Validating..." : "Run final validation"}
              </Button>
              <p className="text-[11px] text-muted-foreground">
                The model is evaluated once on the test split and two reports are generated.
              </p>
            </div>

            {job ? (
              <div className="space-y-2 rounded-xl border p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">{titleCase(job.status)}</span>
                  <span className="tabular-nums text-muted-foreground">{job.progress}%</span>
                </div>
                <Progress value={job.progress} />
                <p className="text-[11px] text-muted-foreground">
                  {job.error || job.message || `Job #${job.id}`}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Final test results</CardTitle>
              <Badge variant="success">
                <Trophy className="h-3 w-3" />
                Locked test evaluation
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
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
                <span>
                  Test rows: <span className="font-medium text-foreground">{formatNumber(finalResult.test_rows)}</span>
                </span>
                <span>
                  Test reused:{" "}
                  <span className="font-medium text-foreground">
                    {finalResult.test_reused ? "Yes" : "No"}
                  </span>
                </span>
                <span>
                  Training run:{" "}
                  <span className="font-medium text-foreground">#{finalResult.training_run_id}</span>
                </span>
              </div>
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

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Reports and exports</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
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
                        {report.filename} · {formatDate(report.created_at)}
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

            <Card>
              <CardHeader>
                <CardTitle>Feature importance</CardTitle>
              </CardHeader>
              <CardContent>
                {finalResult.feature_importance.length ? (
                  <div className="space-y-2">
                    {finalResult.feature_importance.slice(0, 12).map((item) => {
                      const max = Math.max(
                        ...finalResult.feature_importance.map((feature) => feature.importance),
                      );
                      return (
                        <div key={item.feature} className="flex items-center gap-3 text-xs">
                          <span className="w-44 truncate text-muted-foreground">
                            {item.feature}
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full bg-primary/70"
                              style={{ width: `${max ? (item.importance / max) * 100 : 0}%` }}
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
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    This model does not expose feature importance.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button asChild variant="outline">
          <Link href={`/projects/${projectId}/workspace/evaluation`}>
            <ArrowRight className="h-4 w-4 rotate-180" />
            Back to evaluation
          </Link>
        </Button>
        <Button asChild>
          <Link href={`/projects/${projectId}`}>
            Back to project overview
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
