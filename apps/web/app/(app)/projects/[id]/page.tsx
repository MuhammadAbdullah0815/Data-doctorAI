"use client";

import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Circle,
  Database,
  FileSearch,
  FlaskConical,
  Target,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { StatusBadge } from "@/components/workflow/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject, useProjectActivity } from "@/hooks/use-projects";
import { STAGE_META, STAGE_ORDER, TASK_TYPE_LABEL } from "@/lib/stages";
import { formatRelative, percent } from "@/lib/utils";

export default function ProjectOverviewPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const { data: project, isLoading } = useProject(projectId);
  const { data: activity } = useProjectActivity(projectId);

  if (isLoading || !project) {
    return (
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  const nextStage =
    project.workflow.stages.find(
      (stage) => stage.prerequisites_met && stage.status !== "completed",
    ) ?? project.workflow.stages[0];
  const finalComplete =
    project.workflow.stages.find((stage) => stage.key === "final_validation")?.status ===
    "completed";

  return (
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Workflow progress</CardTitle>
            <span className="text-sm font-medium text-primary">
              {percent(project.workflow.completed / Math.max(project.workflow.total, 1))}
            </span>
          </CardHeader>
          <CardContent>
            <Progress
              value={(project.workflow.completed / Math.max(project.workflow.total, 1)) * 100}
            />
            <div className="mt-5 space-y-1.5">
              {STAGE_ORDER.map((key, index) => {
                const stage = project.workflow.stages.find((item) => item.key === key);
                const meta = STAGE_META[key];
                if (!stage || !meta) return null;
                const Icon = meta.icon;
                return (
                  <Link
                    key={key}
                    href={`/projects/${projectId}/workspace/${key}`}
                    className="flex items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 transition hover:border-border hover:bg-muted/40"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg border bg-card text-xs font-medium">
                      {stage.status === "completed" ? (
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      ) : stage.status === "ready" ? (
                        <Circle className="h-3.5 w-3.5 fill-primary/20 text-primary" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{meta.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {meta.description}
                      </span>
                    </span>
                    <StatusBadge status={stage.status} />
                    <Icon className="hidden h-4 w-4 text-muted-foreground sm:block" />
                  </Link>
                );
              })}
            </div>
            {nextStage ? (
              <Button asChild className="mt-5 w-full sm:w-auto">
                <Link href={`/projects/${projectId}/workspace/${nextStage.key}`}>
                  Continue to {STAGE_META[nextStage.key]?.title ?? "workflow"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Project setup</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <Target className="h-3.5 w-3.5" />
                Task
              </p>
              <p className="mt-2 text-sm font-medium">
                {project.task_type ? TASK_TYPE_LABEL[project.task_type] : "Not defined"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {project.target_column
                  ? `Target column: ${project.target_column}`
                  : "No target column selected"}
              </p>
            </div>
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <Database className="h-3.5 w-3.5" />
                Dataset
              </p>
              <p className="mt-2 truncate text-sm font-medium">
                {project.latest_dataset?.filename ?? "No dataset yet"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {project.latest_dataset
                  ? `v${project.latest_dataset.version_number} · ${project.latest_dataset.rows.toLocaleString()} rows · ${project.latest_dataset.columns} columns`
                  : "Upload a CSV or Excel file in the workflow"}
              </p>
            </div>
            <div className="rounded-xl border bg-muted/30 p-4 sm:col-span-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Goal
              </p>
              <p className="mt-2 text-sm">{project.goal || "No goal defined yet."}</p>
              {project.business_context ? (
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {project.business_context}
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Quick actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href={`/projects/${projectId}/workspace/upload`}>
                <Database className="h-4 w-4" />
                Upload or manage data
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href={`/projects/${projectId}/workspace/eda`}>
                <FileSearch className="h-4 w-4" />
                Explore the dataset
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href={`/projects/${projectId}/workspace/model_selection`}>
                <FlaskConical className="h-4 w-4" />
                Configure an experiment
              </Link>
            </Button>
            {finalComplete ? (
              <Button asChild variant="outline" className="w-full justify-start">
                <Link href={`/projects/${projectId}/results`}>
                  <BarChart3 className="h-4 w-4" />
                  View results and downloads
                </Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
          </CardHeader>
          <CardContent>
            {activity?.items.length ? (
              <div className="space-y-4">
                {activity.items.slice(0, 8).map((item) => (
                  <div key={item.id} className="flex gap-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <div>
                      <p className="text-sm capitalize">{item.action.replace(/[._]/g, " ")}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatRelative(item.created_at)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No activity yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
