"use client";

import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  Loader2,
  Save,
  Target,
  TrendingUp,
  TriangleAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLatestDataset } from "@/hooks/use-datasets";
import { useProject, useSaveProblemDefinition } from "@/hooks/use-projects";
import { getApiErrorMessage } from "@/lib/api";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { cn } from "@/lib/utils";

import { StageHeader } from "../stage-header";

const TASK_OPTIONS = [
  {
    value: "classification",
    label: "Classification",
    description: "Predict a category or class label.",
    icon: Users,
  },
  {
    value: "regression",
    label: "Regression",
    description: "Predict a continuous numeric value.",
    icon: TrendingUp,
  },
  {
    value: "clustering",
    label: "Clustering",
    description: "Discover groups without a target.",
    icon: Bot,
  },
  {
    value: "anomaly_detection",
    label: "Anomaly detection",
    description: "Find unusual or rare observations.",
    icon: TriangleAlert,
  },
];

export function ProblemDefinitionStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: project } = useProject(projectId);
  const { data: latest } = useLatestDataset(projectId);
  const save = useSaveProblemDefinition(projectId);

  const [goal, setGoal] = useState("");
  const [taskType, setTaskType] = useState("classification");
  const [targetColumn, setTargetColumn] = useState("");
  const [positiveLabel, setPositiveLabel] = useState("");
  const [businessContext, setBusinessContext] = useState("");
  const [maxMissingPct, setMaxMissingPct] = useState("30");
  const [preferInterpretable, setPreferInterpretable] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!project || hydrated) return;
    setGoal(project.goal || "");
    setTaskType(project.task_type || "classification");
    setTargetColumn(project.target_column || "");
    setPositiveLabel(project.positive_label || "");
    setBusinessContext(project.business_context || "");
    const constraints = project.constraints_json as Record<string, unknown>;
    if (constraints?.max_missing_pct !== undefined) {
      setMaxMissingPct(String(constraints.max_missing_pct));
    }
    if (constraints?.prefer_interpretable !== undefined) {
      setPreferInterpretable(Boolean(constraints.prefer_interpretable));
    }
    setHydrated(true);
  }, [project, hydrated]);

  const columns = useMemo(() => latest?.profile?.columns ?? [], [latest?.profile?.columns]);
  const targetInfo = useMemo(
    () => columns.find((column) => column.name === targetColumn),
    [columns, targetColumn],
  );
  const supervised = taskType === "classification" || taskType === "regression";
  const positiveOptions = targetInfo?.stats.top_values ?? [];

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!goal.trim()) {
      toast.error("Describe the goal of this analysis.");
      return;
    }
    if (supervised && columns.length > 0 && !targetColumn) {
      toast.error("Select a target column for this supervised task.");
      return;
    }
    save.mutate(
      {
        goal: goal.trim(),
        task_type: taskType,
        target_column: supervised ? targetColumn || null : null,
        positive_label: taskType === "classification" ? positiveLabel || null : null,
        business_context: businessContext.trim(),
        constraints: {
          max_missing_pct: Number(maxMissingPct) || 0,
          prefer_interpretable: preferInterpretable,
        },
      },
      {
        onSuccess: () => toast.success("Problem definition saved"),
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  }

  const nextHref = `/projects/${projectId}/workspace/upload`;

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={1}
        title={STAGE_META.problem_definition.title}
        description={STAGE_META.problem_definition.description}
        status={stage.status}
        icon={STAGE_META.problem_definition.icon}
      />

      {stage.status === "completed" ? (
        <div className="flex items-start gap-3 rounded-xl border border-success/20 bg-success/5 p-4 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <div>
            <p className="font-medium text-success">Problem definition complete</p>
            <p className="mt-0.5 text-muted-foreground">
              You can refine it at any time. Downstream stages will be marked stale if the
              target or task type changes.
            </p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>What are you trying to answer?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="goal">Analysis goal</Label>
                <Textarea
                  id="goal"
                  value={goal}
                  onChange={(event) => setGoal(event.target.value)}
                  placeholder="Predict which customers are likely to churn next quarter so the retention team can prioritize outreach."
                  maxLength={4000}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Be specific about the decision this analysis should support.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Task type</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {TASK_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setTaskType(option.value)}
                      className={cn(
                        "flex items-start gap-3 rounded-xl border p-3 text-left transition",
                        taskType === option.value
                          ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "bg-card hover:border-primary/30",
                      )}
                    >
                      <span
                        className={cn(
                          "rounded-lg p-1.5",
                          taskType === option.value
                            ? "bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        <option.icon className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-sm font-medium">{option.label}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {option.description}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="business-context">Business context (optional)</Label>
                <Textarea
                  id="business-context"
                  value={businessContext}
                  onChange={(event) => setBusinessContext(event.target.value)}
                  placeholder="Who will use the result, what action follows, and what constraints matter?"
                  maxLength={4000}
                  className="min-h-20"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Target and success criteria</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {columns.length === 0 ? (
                <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-4 text-sm">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="font-medium">No dataset uploaded yet</p>
                    <p className="mt-0.5 text-muted-foreground">
                      You can save the task type and goal now. Upload data next to choose a
                      target column.
                    </p>
                    <Link
                      href={`/projects/${projectId}/workspace/upload`}
                      className="mt-2 inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      Go to upload
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="target">Target column</Label>
                  <Select
                    id="target"
                    value={targetColumn}
                    onChange={(event) => {
                      setTargetColumn(event.target.value);
                      setPositiveLabel("");
                    }}
                    disabled={!supervised || columns.length === 0}
                  >
                    <option value="">Select a column</option>
                    {columns.map((column) => (
                      <option key={column.name} value={column.name}>
                        {column.name} ({column.semantic_type})
                      </option>
                    ))}
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    {supervised
                      ? "The column the model should learn to predict."
                      : "Unsupervised tasks do not use a target column."}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="positive-label">Positive class (optional)</Label>
                  <Select
                    id="positive-label"
                    value={positiveLabel}
                    onChange={(event) => setPositiveLabel(event.target.value)}
                    disabled={taskType !== "classification" || !positiveOptions.length}
                  >
                    <option value="">Not specified</option>
                    {positiveOptions.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.value} ({item.count})
                      </option>
                    ))}
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    Used for precision, recall, and F1 reporting.
                  </p>
                </div>
              </div>

              {targetInfo ? (
                <div className="rounded-xl border bg-muted/30 p-4">
                  <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    <Target className="h-3.5 w-3.5" />
                    Target preview
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Type</p>
                      <p className="font-medium capitalize">{targetInfo.semantic_type}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Unique values</p>
                      <p className="font-medium">{targetInfo.stats.unique}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Missing</p>
                      <p className="font-medium">{targetInfo.stats.missing_pct}%</p>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="max-missing">Maximum column missingness (%)</Label>
                  <Input
                    id="max-missing"
                    type="number"
                    min={0}
                    max={100}
                    value={maxMissingPct}
                    onChange={(event) => setMaxMissingPct(event.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Columns above this threshold will be flagged during cleaning.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Model preference</Label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-teal-600"
                      checked={preferInterpretable}
                      onChange={(event) => setPreferInterpretable(event.target.checked)}
                    />
                    <span>
                      <span className="block text-sm font-medium">
                        Prefer interpretable models
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Rank linear and tree-based models higher in recommendations.
                      </span>
                    </span>
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button asChild type="button" variant="outline">
              <Link href={`/projects/${projectId}`}>Back to overview</Link>
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
              Save problem definition
            </Button>
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>What happens next</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {[
                "Upload a CSV or Excel dataset and confirm the target.",
                "Profile columns, missingness, and distributions.",
                "Approve cleaning operations and create a versioned dataset.",
                "Prepare features, split the data, and train models.",
              ].map((item, index) => (
                <div key={item} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border bg-card text-xs font-medium">
                    {index + 2}
                  </span>
                  <p className="text-muted-foreground">{item}</p>
                </div>
              ))}
              <Button asChild className="mt-2 w-full" variant="outline">
                <Link href={nextHref}>
                  Continue to upload
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Methodology guardrails</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-5 text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">No leakage:</span> scaling,
                imputation, and encoding are fitted on training rows only.
              </p>
              <p>
                <span className="font-medium text-foreground">Locked test set:</span> test
                rows are never used for tuning or model selection.
              </p>
              <p>
                <span className="font-medium text-foreground">Auditable:</span> changing the
                target marks downstream stages stale so results cannot silently drift.
              </p>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}
