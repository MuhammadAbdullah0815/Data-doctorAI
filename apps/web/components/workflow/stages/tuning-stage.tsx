"use client";

import {
  ArrowRight,
  Database,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useExperiments,
  useJob,
  useStartTuning,
  useTuningRun,
} from "@/hooks/use-ml";
import { getApiErrorMessage } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

export function TuningStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: experimentsData, isLoading } = useExperiments(projectId);
  const startTuning = useStartTuning(projectId);
  const queryClient = useQueryClient();

  const [experimentId, setExperimentId] = useState("");
  const [searchMode, setSearchMode] = useState("randomized");
  const [iterations, setIterations] = useState("10");
  const [folds, setFolds] = useState("3");
  const [jobId, setJobId] = useState<number | null>(null);
  const [tuningRunId, setTuningRunId] = useState<number | null>(null);
  const handledJob = useRef<number | null>(null);

  const { data: job } = useJob(jobId);
  const { data: tuningRun } = useTuningRun(projectId, tuningRunId);
  const experiments = (experimentsData?.items ?? []).filter(
    (experiment) => experiment.latest_training_run,
  );

  useEffect(() => {
    if (!experiments.length || experimentId) return;
    const preferred =
      experiments.find((experiment) => experiment.is_selected) ?? experiments[0];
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
    if (tuningRunId) {
      queryClient.invalidateQueries({ queryKey: qk.tuningRun(projectId, tuningRunId) });
    }
    if (job.status === "completed") {
      toast.success("Hyperparameter tuning completed");
    } else {
      toast.error(job.error || "Tuning failed");
    }
  }, [job, projectId, queryClient, tuningRunId]);

  function handleStart() {
    if (!experimentId) return;
    startTuning.mutate(
      {
        experiment_id: Number(experimentId),
        search_mode: searchMode,
        n_iter: Number(iterations) || 10,
        cv_folds: Number(folds) || 3,
        time_budget_seconds: 120,
      },
      {
        onSuccess: (result) => {
          setJobId(result.job_id);
          setTuningRunId(result.tuning_run_id);
          toast.success("Tuning job queued");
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

  if (!experiments.length) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={10}
          title={STAGE_META.tuning.title}
          description={STAGE_META.tuning.description}
          status={stage.status}
          icon={STAGE_META.tuning.icon}
        />
        <EmptyState
          icon={Database}
          title="Train a model first"
          description="Tuning starts from a completed training run so cross-validation has a fitted pipeline."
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

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={10}
        title={STAGE_META.tuning.title}
        description={STAGE_META.tuning.description}
        status={stage.status}
        icon={STAGE_META.tuning.icon}
        actions={<Badge variant="outline">Validation-only CV</Badge>}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <Card>
          <CardHeader>
            <CardTitle>Search configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Experiment</Label>
              <Select
                value={experimentId}
                onChange={(event) => setExperimentId(event.target.value)}
              >
                {experiments.map((experiment) => (
                  <option key={experiment.id} value={experiment.id}>
                    {experiment.name} · {experiment.algorithm_name ?? experiment.algorithm_key}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Search mode</Label>
              <Select
                value={searchMode}
                onChange={(event) => setSearchMode(event.target.value)}
              >
                <option value="randomized">Randomized search</option>
                <option value="grid">Grid search</option>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Iterations</Label>
                <Input
                  type="number"
                  min="1"
                  max="50"
                  value={iterations}
                  onChange={(event) => setIterations(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>CV folds</Label>
                <Input
                  type="number"
                  min="2"
                  max="5"
                  value={folds}
                  onChange={(event) => setFolds(event.target.value)}
                />
              </div>
            </div>
            <p className="rounded-lg border bg-muted/30 p-3 text-[11px] leading-5 text-muted-foreground">
              Search uses cross-validation on the training split. The validation split remains
              held out for the tuned model, and the test split stays locked.
            </p>
            <Button onClick={handleStart} disabled={!experimentId || startTuning.isPending || Boolean(active)}>
              {startTuning.isPending || active ? <Loader2 className="animate-spin" /> : <SlidersHorizontal />}
              {active ? "Tuning..." : "Start tuning"}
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
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Tuning results</CardTitle>
              {tuningRun?.best_score !== null && tuningRun?.best_score !== undefined ? (
                <Badge variant="success">
                  <Trophy className="h-3 w-3" />
                  {Number(tuningRun.best_score).toFixed(4)}
                </Badge>
              ) : null}
            </CardHeader>
            <CardContent>
              {tuningRun ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
                    <span>
                      Status: <span className="font-medium text-foreground">{titleCase(tuningRun.status)}</span>
                    </span>
                    <span>
                      Trials: <span className="font-medium text-foreground">{tuningRun.trials.length}</span>
                    </span>
                  </div>
                  {Object.keys(tuningRun.best_params ?? {}).length ? (
                    <div>
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium">
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        Best parameters
                      </p>
                      <pre className="overflow-x-auto rounded-xl border bg-muted/30 p-3 text-[11px]">
                        {JSON.stringify(tuningRun.best_params, null, 2)}
                      </pre>
                    </div>
                  ) : null}
                  {tuningRun.trials.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-muted-foreground">
                          <tr className="border-b">
                            {["Rank", "Mean score", "Std", "Parameters"].map((heading) => (
                              <th key={heading} className="px-2 py-2 font-medium">
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {tuningRun.trials.slice(0, 15).map((trial, index) => (
                            <tr key={index} className="border-b last:border-0">
                              <td className="px-2 py-2 tabular-nums">{trial.rank ?? index + 1}</td>
                              <td className="px-2 py-2 tabular-nums">
                                {trial.mean_test_score === null ||
                                trial.mean_test_score === undefined
                                  ? "—"
                                  : Number(trial.mean_test_score).toFixed(4)}
                              </td>
                              <td className="px-2 py-2 tabular-nums text-muted-foreground">
                                {trial.std_test_score === null ||
                                trial.std_test_score === undefined
                                  ? "—"
                                  : Number(trial.std_test_score).toFixed(4)}
                              </td>
                              <td className="max-w-[260px] truncate px-2 py-2 text-muted-foreground">
                                {JSON.stringify(trial.params ?? {})}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      Trial details will appear when the tuning job finishes.
                    </p>
                  )}
                  {tuningRun.error ? (
                    <p className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">
                      {tuningRun.error}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-col items-center py-12 text-center">
                  <SlidersHorizontal className="h-6 w-6 text-muted-foreground" />
                  <p className="mt-3 text-sm font-medium">No tuning run yet</p>
                  <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                    Configure a search to compare parameter combinations using training-only
                    cross-validation.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {stage.status === "completed" ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/final_validation`}>
              Continue to final validation
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
