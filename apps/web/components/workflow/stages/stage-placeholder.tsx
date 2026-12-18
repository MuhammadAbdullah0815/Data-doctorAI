"use client";

import { ArrowLeft, Construction } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { STAGE_META } from "@/lib/stages";
import type { WorkflowStage } from "@/lib/types";

import { StageHeader } from "../stage-header";

export function StagePlaceholder({
  projectId,
  stage,
}: {
  projectId: string;
  stage: WorkflowStage;
}) {
  const meta = STAGE_META[stage.key];
  if (!meta) return null;

  return (
    <div className="space-y-6">
      <StageHeader
        stageNumber={stage.position}
        title={meta.title}
        description={meta.description}
        status={stage.status}
        icon={meta.icon}
      />
      <Card>
        <CardContent className="flex flex-col items-center py-16 text-center">
          <span className="rounded-2xl bg-muted p-3">
            <Construction className="h-6 w-6 text-muted-foreground" />
          </span>
          <h3 className="mt-4 text-base font-semibold">Stage under construction</h3>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            This stage is part of the active build and will be enabled once its backend
            operations and validation rules are implemented.
          </p>
          <Button asChild variant="outline" className="mt-5">
            <Link href={`/projects/${projectId}`}>
              <ArrowLeft className="h-4 w-4" />
              Back to project overview
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
