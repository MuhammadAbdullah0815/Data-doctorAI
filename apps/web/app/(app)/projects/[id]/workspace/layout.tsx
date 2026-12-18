"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { StageNav } from "@/components/workflow/stage-nav";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject } from "@/hooks/use-projects";
import { percent } from "@/lib/utils";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const { data: project, isLoading } = useProject(params.id);

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-2xl border bg-card p-3 shadow-sm">
          <Link
            href={`/projects/${params.id}`}
            className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Project overview
          </Link>
          {isLoading || !project ? (
            <div className="mt-3 space-y-2">
              {Array.from({ length: 7 }).map((_, index) => (
                <Skeleton key={index} className="h-8 w-full" />
              ))}
            </div>
          ) : (
            <>
              <div className="mt-3 flex items-center justify-between px-2">
                <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  Workflow
                </span>
                <Badge variant="secondary">{percent(project.workflow.progress)}</Badge>
              </div>
              <Progress value={project.workflow.progress * 100} className="mx-2 mt-2 h-1.5" />
              <div className="mt-3">
                <StageNav projectId={params.id} workflow={project.workflow} compact />
              </div>
              <div className="mt-3 border-t pt-2">
                <Link
                  href={`/projects/${params.id}/workspace`}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  Jump to current stage
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </>
          )}
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
