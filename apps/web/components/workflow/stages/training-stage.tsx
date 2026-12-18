"use client";

import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  FlaskConical,
  Loader2,
  Play,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useExperiments,
  useJob,
  useTrainExperiment,
  useTrainingRuns,
} from "@/hooks/use-ml";
import { getApiErrorMessage } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { formatDate, titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

function formatMetric(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return Number(value).toFixed(4);
}

export function TrainingStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: experimentsData, isLoading } = useExperiments(projectId);
  const { data: runsData } = useTrainingRuns(projectId);
  const train = useTrainExperiment(projectId);
  const queryClient = useQueryClient();

  const [experimentId, setExperimentId] = useState("");
  const [jobId, setJobId] = useState<number | null>(null);
  const handledJob = useRef<number | null>(null);
  const { data: job } = useJob(jobId);

  const experiments = useMemo(
    () => experimentsData?.items ?? [],
    [experimentsData?.items],
  );
  const runs = runsData?.items ?? [];

  useEffect(() => {
    if (!experiments.length || experimentId) return;
    const preferred = experiments.find((experiment) => experiment.is_selected) ?? experiments[0];
    setExperimentId(String(preferred.id));
  }, [experimentId, experiments]);

  useEffect(() => {
    if (!job || handledJob.current === job.id) return;
    if (job.status !== "completed" && job.status !== "failed") return;
    handledJob.current = job.id;
    queryClient.invalidateQueries({ queryKey: qk.project(projectId) });
    queryClient.invalidateQueries({ queryKey: qk.experiments(projectId) });
    queryClient.invalidateQueries({ queryKey: qk.trainingRuns(projectId) });
    queryClient.invalidateQueries({ queryKey: qk.results(projectId) });
    if (job.status === "completed") {
      toast.success(job.message || "Training completed");
    } else {
      toast.error(job.error || "Training failed");
    }
  }, [job, projectId, queryClient]);

  function handleTrain() {
    if (!experimentId) return;
    train.mutate(Number(experimentId), {
      onSuccess: (result) => {
        setJobId(result.job_id);
        toast.success("Training job queued");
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

  if (!experiments.length) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={8}
          title={STAGE_META.training.title}
          description={STAGE_META.training.description}
          status={stage.status}
          icon={STAGE_META.training.icon}
        />
        <EmptyState
          icon={Database}
          title="No experiments configured"
          description="Create and select an experiment before training a model."
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/model_selection`}>
                Go to model selection
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const active =
    job && (job.status === "pending" || job.status === "queued" || job.status === "running");

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={8}
        title={STAGE_META.training.title}
        description={STAGE_META.training.description}
        status={stage.status}
        icon={STAGE_META.training.icon}
        actions={<Badge variant="outline">{runs.length} training runs</Badge>}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <Card>
          <CardHeader>
            <CardTitle>Start a training run</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Experiment</p>
              <Select
                value={experimentId}
                onChange={(event) => setExperimentId(event.target.value)}
              >
                {experiments.map((experiment) => (
                  <option key={experiment.id} value={experiment.id}>
                    {experiment.name} · {experiment.algorithm_name ?? experiment.algorithm_key}
                    {experiment.is_selected ? " (selected)" : ""}
                  </option>
                ))}
              </Select>
            </div>

            <div className="rounded-xl border bg-muted/20 p-3 text-xs leading-5 text-muted-foreground">
              <p className="flex items-center gap-2 font-medium text-foreground">
                <Bot className="h-3.5 w-3.5 text-primary" />
                Leakage-safe pipeline
              </p>
              <p className="mt-1">
                Imputers, encoders, and scalers fit on the training split only. Validation metrics
                drive comparison; the test set stays locked.
              </p>
            </div>

            <Button onClick={handleTrain} disabled={!experimentId || train.isPending || Boolean(active)}>
              {train.isPending || active ? <Loader2 className="animate-spin" /> : <Play />}
              {active ? "Training..." : "Train model"}
            </Button>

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

            {stage.status === "completed" ? (
              <div className="flex items-center gap-2 rounded-xl border border-success/20 bg-success/5 p-3 text-xs text-success">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Validation metrics are ready for review.
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Training history</CardTitle>
            <Badge variant="secondary">{runs.length}</Badge>
          </CardHeader>
          <CardContent>
            {runs.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      {["Run", "Experiment", "Status", "Primary metric", "Finished"].map(
                        (heading) => (
                          <th key={heading} className="whitespace-nowrap px-2 py-2 font-medium">
                            {heading}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run) => (
                      <tr key={run.id} className="border-b last:border-0">
                        <td className="px-2 py-3 font-medium">#{run.id}</td>
                        <td className="max-w-[180px] truncate px-2 py-3">
                          {run.experiment_name ?? `Experiment ${run.experiment_id}`}
                        </td>
                        <td className="px-2 py-3">
                          <Badge
                            variant={
                              run.status === "completed"
                                ? "success"
                                : run.status === "failed"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {titleCase(run.status)}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-2 py-3 tabular-nums">
                          {formatMetric(run.primary_metric?.value)}
                          {run.primary_metric?.name ? (
                            <span className="ml-1 text-[10px] text-muted-foreground">
                              {titleCase(run.primary_metric.name)}
                            </span>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-2 py-3 text-muted-foreground">
                          {formatDate(run.finished_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col items-center py-12 text-center">
                <FlaskConical className="h-6 w-6 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">No training runs yet</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Queue your first experiment to generate validation metrics and model artifacts.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {stage.status === "completed" ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/evaluation`}>
              Review evaluation
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
