"use client";

import { Loader2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useProject } from "@/hooks/use-projects";

export default function WorkspaceIndexPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: project, isLoading } = useProject(params.id);

  useEffect(() => {
    if (!project) return;
    const next =
      project.workflow.stages.find(
        (stage) => stage.prerequisites_met && stage.status !== "completed",
      ) ?? project.workflow.stages[0];
    router.replace(`/projects/${params.id}/workspace/${next?.key ?? "problem_definition"}`);
  }, [project, params.id, router]);

  return (
    <div className="flex min-h-[400px] items-center justify-center text-sm text-muted-foreground">
      {isLoading ? (
        <span className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening current stage...
        </span>
      ) : null}
    </div>
  );
}
