"use client";

import { CheckCircle2, Loader2, Sparkles, Target } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useConfirmTarget } from "@/hooks/use-datasets";
import { getApiErrorMessage } from "@/lib/api";
import { TASK_TYPE_LABEL } from "@/lib/stages";
import type { DatasetProfile } from "@/lib/types";

export function TargetConfirm({
  projectId,
  versionId,
  profile,
  taskType,
  currentTarget,
  currentPositiveLabel,
}: {
  projectId: string;
  versionId: number;
  profile: DatasetProfile;
  taskType: string | null;
  currentTarget: string | null;
  currentPositiveLabel: string | null;
}) {
  const [target, setTarget] = useState(currentTarget ?? "");
  const [positive, setPositive] = useState(currentPositiveLabel ?? "");
  const confirm = useConfirmTarget(projectId);

  useEffect(() => {
    setTarget(currentTarget ?? "");
    setPositive(currentPositiveLabel ?? "");
  }, [currentTarget, currentPositiveLabel, versionId]);

  const supervised = taskType === "classification" || taskType === "regression";
  const targetInfo = useMemo(
    () => profile.columns.find((column) => column.name === target),
    [profile.columns, target],
  );

  function handleConfirm() {
    if (supervised && !target) {
      toast.error("Choose a target column first.");
      return;
    }
    confirm.mutate(
      {
        versionId,
        target_column: supervised ? target || null : null,
        positive_label: taskType === "classification" ? positive || null : null,
      },
      {
        onSuccess: () => toast.success("Target confirmed"),
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="secondary">
          {taskType ? TASK_TYPE_LABEL[taskType] : "Task not defined"}
        </Badge>
        {currentTarget ? (
          <Badge variant="success">
            <CheckCircle2 className="h-3 w-3" />
            Target: {currentTarget}
          </Badge>
        ) : (
          <Badge variant="warning">Target not confirmed</Badge>
        )}
      </div>

      {!taskType ? (
        <div className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
          Save the problem definition first so the app knows whether this is a supervised
          task.
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="confirm-target">Target column</Label>
              <Select
                id="confirm-target"
                value={target}
                onChange={(event) => {
                  setTarget(event.target.value);
                  setPositive("");
                }}
                disabled={!supervised}
              >
                <option value="">Select a column</option>
                {profile.columns.map((column) => (
                  <option key={column.name} value={column.name}>
                    {column.name} ({column.semantic_type}, {column.stats.unique} unique)
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-positive">Positive class</Label>
              <Select
                id="confirm-positive"
                value={positive}
                onChange={(event) => setPositive(event.target.value)}
                disabled={taskType !== "classification" || !targetInfo}
              >
                <option value="">Not specified</option>
                {(targetInfo?.stats.top_values ?? []).map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.value} ({item.count})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {profile.target_suggestions.length ? (
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5" />
                Suggested targets
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {profile.target_suggestions.slice(0, 4).map((suggestion) => (
                  <button
                    key={suggestion.column}
                    type="button"
                    onClick={() => setTarget(suggestion.column)}
                    className="rounded-lg border bg-card px-3 py-2 text-left text-xs transition hover:border-primary/40"
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      <Target className="h-3 w-3 text-primary" />
                      {suggestion.column}
                    </span>
                    <span className="mt-0.5 block text-muted-foreground">
                      {suggestion.reason}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <Button onClick={handleConfirm} disabled={confirm.isPending}>
            {confirm.isPending ? <Loader2 className="animate-spin" /> : null}
            Confirm target
          </Button>
        </>
      )}
    </div>
  );
}
