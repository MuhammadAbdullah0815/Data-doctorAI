import { Badge } from "@/components/ui/badge";
import { STATUS_LABEL, STATUS_VARIANT } from "@/lib/stages";
import type { StageStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export function StatusBadge({
  status,
  className,
}: {
  status: StageStatus | string;
  className?: string;
}) {
  const normalized = (status in STATUS_LABEL ? status : "not_started") as StageStatus;
  return (
    <Badge variant={STATUS_VARIANT[normalized]} className={cn(className)}>
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          normalized === "completed" && "bg-success",
          normalized === "in_progress" && "animate-pulse bg-primary",
          normalized === "failed" && "bg-destructive",
          normalized === "needs_review" && "bg-warning",
          normalized === "ready" && "bg-accent",
          normalized === "stale" && "bg-warning",
          normalized === "not_started" && "bg-muted-foreground/40",
          normalized === "unavailable" && "bg-muted-foreground/40",
        )}
      />
      {STATUS_LABEL[normalized]}
    </Badge>
  );
}
