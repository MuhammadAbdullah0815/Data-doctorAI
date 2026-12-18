"use client";

import { useProject } from "@/hooks/use-projects";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Workflow } from "lucide-react";
import Link from "next/link";

import { CleaningStage } from "./stages/cleaning-stage";
import { EdaStage } from "./stages/eda-stage";
import { EvaluationStage } from "./stages/evaluation-stage";
import { FeaturesStage } from "./stages/features-stage";
import { FinalValidationStage } from "./stages/final-validation-stage";
import { ModelSelectionStage } from "./stages/model-selection-stage";
import { ProblemDefinitionStage } from "./stages/problem-definition-stage";
import { SplitStage } from "./stages/split-stage";
import { StagePlaceholder } from "./stages/stage-placeholder";
import { TrainingStage } from "./stages/training-stage";
import { TuningStage } from "./stages/tuning-stage";
import { UploadStage } from "./stages/upload-stage";

const IMPLEMENTED = new Set([
  "problem_definition",
  "upload",
  "eda",
  "cleaning",
  "features",
  "split",
  "model_selection",
  "training",
  "evaluation",
  "tuning",
  "final_validation",
]);

export function StageRouter({
  projectId,
  stageKey,
}: {
  projectId: string;
  stageKey: string;
}) {
  const { data: project, isLoading } = useProject(projectId);

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const stage: WorkflowStage | undefined = project?.workflow.stages.find(
    (item) => item.key === stageKey,
  );

  if (!project || !stage || !STAGE_META[stageKey]) {
    return (
      <EmptyState
        icon={Workflow}
        title="Unknown workflow stage"
        description="This stage does not exist in the current workflow."
        action={
          <Button asChild variant="outline">
            <Link href={`/projects/${projectId}`}>Back to project</Link>
          </Button>
        }
      />
    );
  }

  if (stageKey === "problem_definition") {
    return <ProblemDefinitionStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "upload") {
    return <UploadStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "eda") {
    return <EdaStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "cleaning") {
    return <CleaningStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "features") {
    return <FeaturesStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "split") {
    return <SplitStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "model_selection") {
    return <ModelSelectionStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "training") {
    return <TrainingStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "evaluation") {
    return <EvaluationStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "tuning") {
    return <TuningStage projectId={projectId} stage={stage} />;
  }
  if (stageKey === "final_validation") {
    return <FinalValidationStage projectId={projectId} stage={stage} />;
  }
  if (!IMPLEMENTED.has(stageKey)) {
    return <StagePlaceholder projectId={projectId} stage={stage} />;
  }

  return <StagePlaceholder projectId={projectId} stage={stage} />;
}
