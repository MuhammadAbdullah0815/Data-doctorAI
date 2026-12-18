import type { LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";

import { StatusBadge } from "./status-badge";

export function StageHeader({
  stageNumber,
  title,
  description,
  status,
  icon: Icon,
  badge,
  actions,
}: {
  stageNumber: number;
  title: string;
  description: string;
  status?: string;
  icon: LucideIcon;
  badge?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-4">
        <div className="hidden rounded-2xl border bg-card p-3 shadow-sm sm:block">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
              Step {stageNumber} of 11
            </span>
            {badge ? <Badge variant="secondary">{badge}</Badge> : null}
            {status ? <StatusBadge status={status} /> : null}
          </div>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}
