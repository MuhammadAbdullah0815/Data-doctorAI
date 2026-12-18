"use client";

import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  Loader2,
  Plus,
  Sparkles,
  Star,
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  useCreateExperiment,
  useExperiments,
  useLatestFeatures,
  useLatestSplit,
  useModelCatalog,
  useSelectExperiment,
} from "@/hooks/use-ml";
import { getApiErrorMessage } from "@/lib/api";
import { STAGE_META } from "@/lib/stages";
import type { Experiment, ModelCatalogItem, WorkflowStage } from "@/lib/types";
import { titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

function metricValue(experiment: Experiment): string | null {
  const metric = experiment.latest_training_run?.primary_metric;
  if (!metric || metric.value === null || metric.value === undefined) return null;
  return `${titleCase(metric.name ?? "score")}: ${Number(metric.value).toFixed(3)}`;
}

export function ModelSelectionStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: features } = useLatestFeatures(projectId);
  const { data: split } = useLatestSplit(projectId);
  const { data: catalog, isLoading } = useModelCatalog(projectId);
  const { data: experimentsData } = useExperiments(projectId);
  const createExperiment = useCreateExperiment(projectId);
  const selectExperiment = useSelectExperiment(projectId);

  const [algorithmKey, setAlgorithmKey] = useState("");
  const [name, setName] = useState("");
  const [parameters, setParameters] = useState("{}");

  const experiments = experimentsData?.items ?? [];
  const models = useMemo(() => catalog?.catalog ?? [], [catalog?.catalog]);
  const recommended = useMemo(
    () => catalog?.recommended ?? [],
    [catalog?.recommended],
  );
  const selectedModel = useMemo(
    () => models.find((model) => model.key === algorithmKey) ?? null,
    [algorithmKey, models],
  );
  const ready = Boolean(features?.feature_config && split?.split);

  useEffect(() => {
    if (!models.length || algorithmKey) return;
    const defaultModel = recommended[0] ?? models[0];
    setAlgorithmKey(defaultModel.key);
    setName(`${defaultModel.name} baseline`);
    setParameters(JSON.stringify(defaultModel.default_params, null, 2));
  }, [algorithmKey, models, recommended]);

  function chooseModel(model: ModelCatalogItem) {
    setAlgorithmKey(model.key);
    setName(`${model.name} baseline`);
    setParameters(JSON.stringify(model.default_params, null, 2));
  }

  function handleCreate() {
    if (!selectedModel) return;
    let parsed: Record<string, unknown>;
    try {
      const value = JSON.parse(parameters || "{}");
      if (!value || Array.isArray(value) || typeof value !== "object") {
        throw new Error("Hyperparameters must be a JSON object.");
      }
      parsed = value as Record<string, unknown>;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invalid JSON.");
      return;
    }
    createExperiment.mutate(
      {
        name: name.trim() || `${selectedModel.name} baseline`,
        algorithm_key: selectedModel.key,
        hyperparameters: parsed,
      },
      {
        onSuccess: (result) => {
          selectExperiment.mutate(result.experiment.id);
          toast.success("Experiment configured and selected");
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

  if (!ready) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={7}
          title={STAGE_META.model_selection.title}
          description={STAGE_META.model_selection.description}
          status={stage.status}
          icon={STAGE_META.model_selection.icon}
        />
        <EmptyState
          icon={Database}
          title="Split required"
          description="Create a feature configuration and dataset split before choosing models."
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/split`}>Go to split</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={7}
        title={STAGE_META.model_selection.title}
        description={STAGE_META.model_selection.description}
        status={stage.status}
        icon={STAGE_META.model_selection.icon}
        actions={
          <Badge variant="secondary">
            {catalog?.row_count ? `${catalog.row_count} training rows` : "Dataset ready"}
          </Badge>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {models.map((model) => (
              <button
                key={model.key}
                type="button"
                onClick={() => chooseModel(model)}
                className={`rounded-2xl border p-4 text-left transition ${
                  algorithmKey === model.key
                    ? "border-primary/40 bg-primary/5 shadow-sm"
                    : "bg-card hover:border-primary/20 hover:bg-muted/30"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-xl bg-muted p-2">
                    <Bot className="h-4 w-4 text-primary" />
                  </span>
                  <Badge variant={model.recommendation_score >= 90 ? "success" : "outline"}>
                    {model.recommendation_score}
                  </Badge>
                </div>
                <p className="mt-3 text-sm font-semibold">{model.name}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {model.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge variant="secondary">{titleCase(model.family)}</Badge>
                  {model.scoring ? <Badge variant="outline">{model.scoring}</Badge> : null}
                </div>
              </button>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Experiment setup</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Experiment name</Label>
                <Input value={name} onChange={(event) => setName(event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Hyperparameters (JSON)</Label>
                <Textarea
                  value={parameters}
                  onChange={(event) => setParameters(event.target.value)}
                  className="min-h-40 font-mono text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  Values override the model defaults. They are validated before the experiment is
                  created.
                </p>
              </div>
              <Button
                onClick={handleCreate}
                disabled={!selectedModel || createExperiment.isPending}
              >
                {createExperiment.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                Create experiment
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Experiments</CardTitle>
              <Badge variant="secondary">{experiments.length}</Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              {experiments.length ? (
                experiments.map((experiment) => (
                  <div key={experiment.id} className="rounded-xl border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{experiment.name}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {experiment.algorithm_name ?? titleCase(experiment.algorithm_key)} ·{" "}
                          {titleCase(experiment.status)}
                        </p>
                      </div>
                      {experiment.is_selected ? (
                        <Badge variant="success">
                          <Star className="h-3 w-3" />
                          Selected
                        </Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => selectExperiment.mutate(experiment.id)}
                          disabled={selectExperiment.isPending}
                        >
                          Select
                        </Button>
                      )}
                    </div>
                    {metricValue(experiment) ? (
                      <p className="mt-2 text-xs font-medium text-primary">
                        {metricValue(experiment)}
                      </p>
                    ) : (
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Not trained yet
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Configure your first experiment from the model cards.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Selection guidance</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-5 text-muted-foreground">
              <p className="flex gap-2">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                Recommendation scores consider row count, class count, and task type.
              </p>
              <p>Start with the recommended baseline, then compare two or three alternatives.</p>
              <p>
                Select the experiment that balances validation performance, interpretability, and
                runtime before final validation.
              </p>
              {catalog?.recommended.length ? (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="font-medium text-foreground">Top recommendations</p>
                  <p className="mt-1">
                    {catalog.recommended.map((model) => model.name).join(" · ")}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {stage.status === "completed" ? (
            <div className="flex items-center gap-2 rounded-xl border border-success/20 bg-success/5 p-4 text-sm text-success">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Model selection complete. Train experiments next.
            </div>
          ) : null}
        </div>
      </div>

      {stage.status === "completed" ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/training`}>
              Continue to training
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
