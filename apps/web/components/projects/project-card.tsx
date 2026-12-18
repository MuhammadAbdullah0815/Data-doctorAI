import { ArrowUpRight, Database, FlaskConical } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { TASK_TYPE_LABEL } from "@/lib/stages";
import type { Project } from "@/lib/types";
import { formatRelative, percent } from "@/lib/utils";

export function ProjectCard({ project }: { project: Project }) {
  const completed = project.workflow.completed;
  const total = project.workflow.total || 11;
  const nextStage =
    project.workflow.stages.find(
      (stage) => stage.prerequisites_met && stage.status !== "completed",
    ) ?? project.workflow.stages[0];

  return (
    <Link
      href={`/projects/${project.id}`}
      className="group flex flex-col rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold">{project.name}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Updated {formatRelative(project.updated_at)}
          </p>
        </div>
        <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:text-primary" />
      </div>

      <p className="mt-3 line-clamp-2 min-h-10 text-sm leading-5 text-muted-foreground">
        {project.description || "No description yet."}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {project.task_type ? (
          <Badge variant="secondary">{TASK_TYPE_LABEL[project.task_type]}</Badge>
        ) : (
          <Badge variant="outline">Task not defined</Badge>
        )}
        {project.latest_dataset ? (
          <Badge variant="outline" className="gap-1">
            <Database className="h-3 w-3" />
            {project.latest_dataset.rows.toLocaleString()} rows
          </Badge>
        ) : null}
        {project.experiment_count > 0 ? (
          <Badge variant="outline" className="gap-1">
            <FlaskConical className="h-3 w-3" />
            {project.experiment_count} experiments
          </Badge>
        ) : null}
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            {completed}/{total} stages · {nextStage ? nextStage.title : "Complete"}
          </span>
          <span className="font-medium text-primary">{percent(completed / total)}</span>
        </div>
        <Progress value={(completed / total) * 100} className="mt-2 h-1.5" />
      </div>
    </Link>
  );
}
