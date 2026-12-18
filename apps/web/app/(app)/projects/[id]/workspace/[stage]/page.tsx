"use client";

import { useParams } from "next/navigation";

import { StageRouter } from "@/components/workflow/stage-router";

export default function WorkspaceStagePage() {
  const params = useParams<{ id: string; stage: string }>();
  return <StageRouter projectId={params.id} stageKey={params.stage} />;
}
