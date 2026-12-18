"use client";

import { Check, Lock } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";

import { STAGE_META, STAGE_ORDER } from "@/lib/stages";
import type { Workflow } from "@/lib/types";
import { cn } from "@/lib/utils";

export function StageNav({
  projectId,
  workflow,
  compact = false,
}: {
  projectId: number | string;
  workflow: Workflow;
  compact?: boolean;
}) {
  const pathname = usePathname();
  const stageMap = useMemo(
    () => new Map(workflow.stages.map((stage) => [stage.key, stage])),
    [workflow.stages],
  );

  return (
    <nav className={cn("space-y-1", compact && "space-y-0.5")}>
      {STAGE_ORDER.map((key, index) => {
        const meta = STAGE_META[key];
        const stage = stageMap.get(key);
        if (!meta || !stage) return null;
        const href = `/projects/${projectId}/workspace/${key}`;
        const active = pathname === href;
        const locked =
          !stage.prerequisites_met &&
          !["completed", "in_progress", "needs_review"].includes(stage.status);
        const Icon = meta.icon;

        return (
          <Link
            key={key}
            href={href}
            className={cn(
              "group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition",
              active
                ? "bg-primary/10 font-medium text-primary"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              locked && "opacity-60",
            )}
          >
            <span
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold",
                stage.status === "completed" &&
                  "border-success/30 bg-success/10 text-success",
                stage.status === "in_progress" &&
                  "border-primary/30 bg-primary/10 text-primary",
                stage.status === "failed" &&
                  "border-destructive/30 bg-destructive/10 text-destructive",
                active && stage.status !== "completed" && "border-primary/40 bg-card",
              )}
            >
              {stage.status === "completed" ? (
                <Check className="h-3.5 w-3.5" />
              ) : locked ? (
                <Lock className="h-3 w-3" />
              ) : (
                index + 1
              )}
            </span>
            <span className="truncate">{compact ? meta.short : meta.title}</span>
            <Icon className="ml-auto h-3.5 w-3.5 opacity-0 transition group-hover:opacity-50" />
          </Link>
        );
      })}
    </nav>
  );
}
