"use client";

import {
  ArrowRight,
  Database,
  GitCompareArrows,
  Loader2,
  LockKeyhole,
  Split,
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
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useLatestDataset } from "@/hooks/use-datasets";
import {
  useCreateSplit,
  useLatestFeatures,
  useLatestSplit,
} from "@/hooks/use-ml";
import { getApiErrorMessage } from "@/lib/api";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { formatDate, formatNumber, titleCase } from "@/lib/utils";

import { StageHeader } from "../stage-header";

export function SplitStage({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const { data: features, isLoading: featuresLoading } = useLatestFeatures(projectId);
  const { data: latest } = useLatestDataset(projectId);
  const { data: latestSplit, isLoading: splitLoading } = useLatestSplit(projectId);
  const createSplit = useCreateSplit(projectId);

  const featureConfig = features?.feature_config ?? null;
  const split = latestSplit?.split ?? null;
  const profile = latest?.profile ?? null;

  const [method, setMethod] = useState("random");
  const [train, setTrain] = useState("0.7");
  const [validation, setValidation] = useState("0.15");
  const [test, setTest] = useState("0.15");
  const [seed, setSeed] = useState("42");
  const [stratify, setStratify] = useState(false);
  const [groupColumn, setGroupColumn] = useState("");
  const [timeColumn, setTimeColumn] = useState("");

  const total = useMemo(
    () => Number(train) + Number(validation) + Number(test),
    [train, validation, test],
  );
  const columns = useMemo(() => profile?.columns ?? [], [profile?.columns]);

  useEffect(() => {
    if (split) {
      setMethod(split.method);
      setTrain(String(split.ratios.train));
      setValidation(String(split.ratios.validation));
      setTest(String(split.ratios.test));
      setSeed(String(split.seed));
    }
  }, [split]);

  if (featuresLoading || splitLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!featureConfig) {
    return (
      <div className="space-y-6">
        <StageHeader
          stageNumber={6}
          title={STAGE_META.split.title}
          description={STAGE_META.split.description}
          status={stage.status}
          icon={STAGE_META.split.icon}
        />
        <EmptyState
          icon={Database}
          title="Feature preparation required"
          description="Save a feature configuration before splitting the dataset."
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}/workspace/features`}>Go to features</Link>
            </Button>
          }
        />
      </div>
    );
  }

  function handleCreate() {
    if (!featureConfig) return;
    if (Math.abs(total - 1) > 0.001) {
      toast.error("Split ratios must add up to 1.0.");
      return;
    }
    if (method === "group" && !groupColumn) {
      toast.error("Select a group column for grouped splitting.");
      return;
    }
    if (method === "time" && !timeColumn) {
      toast.error("Select a time column for time-based splitting.");
      return;
    }
    createSplit.mutate(
      {
        dataset_version_id: featureConfig.dataset_version_id,
        method,
        ratios: {
          train: Number(train),
          validation: Number(validation),
          test: Number(test),
        },
        seed: Number(seed) || 42,
        stratify,
        group_column: method === "group" ? groupColumn : null,
        time_column: method === "time" ? timeColumn : null,
        target_column: featureConfig.config.target_column,
      },
      {
        onSuccess: () => toast.success("Split created and test set locked"),
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  }

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={6}
        title={STAGE_META.split.title}
        description={STAGE_META.split.description}
        status={stage.status}
        icon={STAGE_META.split.icon}
        actions={<Badge variant="outline">Dataset v{featureConfig.dataset_version_id}</Badge>}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader>
            <CardTitle>Split configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Method</Label>
              <Select value={method} onChange={(event) => setMethod(event.target.value)}>
                <option value="random">Random</option>
                <option value="stratified">Stratified</option>
                <option value="group">Grouped</option>
                <option value="time">Time-based</option>
              </Select>
            </div>

            {method === "group" ? (
              <div className="space-y-2">
                <Label>Group column</Label>
                <Select
                  value={groupColumn}
                  onChange={(event) => setGroupColumn(event.target.value)}
                >
                  <option value="">Select a column</option>
                  {columns.map((column) => (
                    <option key={column.name} value={column.name}>
                      {column.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}

            {method === "time" ? (
              <div className="space-y-2">
                <Label>Time column</Label>
                <Select
                  value={timeColumn}
                  onChange={(event) => setTimeColumn(event.target.value)}
                >
                  <option value="">Select a column</option>
                  {columns.map((column) => (
                    <option key={column.name} value={column.name}>
                      {column.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Train", value: train, setValue: setTrain },
                { label: "Validation", value: validation, setValue: setValidation },
                { label: "Test", value: test, setValue: setTest },
              ].map((item) => (
                <div key={item.label} className="space-y-2">
                  <Label>{item.label}</Label>
                  <Input
                    type="number"
                    min="0.05"
                    max="0.9"
                    step="0.05"
                    value={item.value}
                    onChange={(event) => item.setValue(event.target.value)}
                  />
                </div>
              ))}
            </div>

            <div
              className={`rounded-lg border p-3 text-xs ${
                Math.abs(total - 1) > 0.001
                  ? "border-destructive/30 bg-destructive/5 text-destructive"
                  : "border-success/20 bg-success/5 text-success"
              }`}
            >
              Ratios total {(total * 100).toFixed(0)}%
              {Math.abs(total - 1) > 0.001 ? " — must equal 100%" : ""}
            </div>

            <div className="space-y-2">
              <Label>Random seed</Label>
              <Input
                type="number"
                value={seed}
                onChange={(event) => setSeed(event.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border"
                checked={stratify}
                onChange={(event) => setStratify(event.target.checked)}
                disabled={method !== "random"}
              />
              Stratify by target class
            </label>

            <Button onClick={handleCreate} disabled={createSplit.isPending}>
              {createSplit.isPending ? <Loader2 className="animate-spin" /> : <Split />}
              Create split and lock test set
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-6">
          {split ? (
            <>
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle>Current split</CardTitle>
                  <Badge variant="success">
                    <LockKeyhole className="h-3 w-3" />
                    {split.test_used_at ? "Test used" : "Test locked"}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: "Train", value: split.counts.train, tone: "bg-primary" },
                      { label: "Validation", value: split.counts.validation, tone: "bg-accent" },
                      { label: "Test", value: split.counts.test, tone: "bg-warning" },
                    ].map((item) => (
                      <div key={item.label} className="rounded-xl border p-3">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          {item.label}
                        </p>
                        <p className="mt-1 text-xl font-semibold tabular-nums">
                          {formatNumber(item.value)}
                        </p>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full ${item.tone}`}
                            style={{
                              width: `${
                                (item.value /
                                  (split.counts.train +
                                    split.counts.validation +
                                    split.counts.test)) *
                                100
                              }%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
                    <span>Method: {titleCase(split.method)}</span>
                    <span>Seed: {split.seed}</span>
                    <span>Created: {formatDate(split.created_at)}</span>
                  </div>
                  {split.test_used_at ? (
                    <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs">
                      The locked test set was used on {formatDate(split.test_used_at)}. Reusing it
                      weakens final validation as an unbiased estimate.
                    </p>
                  ) : null}
                </CardContent>
              </Card>

              {Object.keys(split.class_distribution.splits ?? {}).length ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Class distribution</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {Object.entries(split.class_distribution.splits ?? {}).map(
                      ([kind, distribution]) => (
                        <div key={kind}>
                          <p className="mb-1.5 text-xs font-medium">{titleCase(kind)}</p>
                          <div className="space-y-1">
                            {Object.entries(distribution).map(([label, count]) => {
                              const totalForSplit = Object.values(distribution).reduce(
                                (sum, value) => sum + value,
                                0,
                              );
                              return (
                                <div key={label} className="flex items-center gap-2 text-xs">
                                  <span className="w-28 truncate text-muted-foreground">
                                    {label}
                                  </span>
                                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                    <div
                                      className="h-full bg-primary/70"
                                      style={{ width: `${(count / totalForSplit) * 100}%` }}
                                    />
                                  </div>
                                  <span className="w-10 text-right tabular-nums">{count}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ),
                    )}
                  </CardContent>
                </Card>
              ) : null}
            </>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center py-14 text-center">
                <span className="rounded-2xl bg-muted p-3">
                  <GitCompareArrows className="h-6 w-6 text-muted-foreground" />
                </span>
                <h3 className="mt-4 text-base font-semibold">No split created yet</h3>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Create reproducible train, validation, and test partitions. The test set is
                  locked until final validation.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Leakage guardrails</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-5 text-muted-foreground">
              <p>Rows with a missing target are removed before splitting.</p>
              <p>Each split must contain at least two rows and every ratio at least 5%.</p>
              <p>Stratification falls back to a random split if a target class is too rare.</p>
              <p>The test set is used only once for final validation unless explicitly confirmed.</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {stage.status === "completed" ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={`/projects/${projectId}/workspace/model_selection`}>
              Continue to model selection
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
