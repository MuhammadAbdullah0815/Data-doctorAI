"use client";

import {
  ArrowRight,
  BarChart3,
  Database,
  LayoutDashboard,
  Settings2,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject } from "@/hooks/use-projects";
import { TASK_TYPE_LABEL } from "@/lib/stages";
import { cn, percent } from "@/lib/utils";

export function ProjectHeader({ projectId }: { projectId: string }) {
  const { data: project, isLoading, error } = useProject(projectId);
  const pathname = usePathname();

  if (isLoading) {
    return (
      <div className="border-b bg-card/40">
        <div className="space-y-3 px-4 py-5 sm:px-6 lg:px-8">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-2 w-full max-w-md" />
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6">
          <h2 className="font-semibold">Project not available</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            It may have been deleted or you do not have access.
          </p>
          <Button asChild variant="outline" className="mt-4">
            <Link href="/projects">Back to projects</Link>
          </Button>
        </div>
      </div>
    );
  }

  const nextStage =
    project.workflow.stages.find(
      (stage) => stage.prerequisites_met && stage.status !== "completed",
    ) ?? project.workflow.stages[0];
  const tabs = [
    { href: `/projects/${projectId}`, label: "Overview", icon: LayoutDashboard, exact: true },
    {
      href: `/projects/${projectId}/workspace/${nextStage?.key ?? "problem_definition"}`,
      label: "Workspace",
      icon: Workflow,
      exact: false,
      match: `/projects/${projectId}/workspace`,
    },
    {
      href: `/projects/${projectId}/results`,
      label: "Results",
      icon: BarChart3,
      exact: true,
    },
    {
      href: `/projects/${projectId}/settings`,
      label: "Settings",
      icon: Settings2,
      exact: true,
    },
  ];

  return (
    <div className="border-b bg-card/40">
      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link href="/projects" className="transition hover:text-foreground">
            Projects
          </Link>
          <span>/</span>
          <span className="text-foreground">{project.name}</span>
        </div>
        <div className="mt-2 flex flex-col gap-4 pb-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{project.name}</h1>
              {project.task_type ? (
                <Badge variant="secondary">{TASK_TYPE_LABEL[project.task_type]}</Badge>
              ) : (
                <Badge variant="outline">Task undefined</Badge>
              )}
              {project.target_column ? (
                <Badge variant="outline">Target: {project.target_column}</Badge>
              ) : null}
            </div>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {project.goal || project.description || "No goal defined yet."}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5" />
                {project.latest_dataset
                  ? `${project.latest_dataset.filename} · ${project.latest_dataset.rows.toLocaleString()} rows`
                  : "No dataset uploaded"}
              </span>
              <span>
                {project.workflow.completed}/{project.workflow.total} stages complete ·{" "}
                {percent(project.workflow.completed / Math.max(project.workflow.total, 1))}
              </span>
            </div>
          </div>
          <Button asChild className="shrink-0">
            <Link href={`/projects/${projectId}/workspace/${nextStage?.key ?? "problem_definition"}`}>
              {project.workflow.completed === 0 ? "Start workflow" : "Continue workflow"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
        <Progress
          value={(project.workflow.completed / Math.max(project.workflow.total, 1)) * 100}
          className="h-1"
        />
        <div className="mt-4 flex gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = tab.exact
              ? pathname === tab.href
              : pathname.startsWith(tab.match ?? tab.href);
            return (
              <Link
                key={tab.label}
                href={tab.href}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition",
                  active
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <tab.icon className="h-4 w-4" />
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
