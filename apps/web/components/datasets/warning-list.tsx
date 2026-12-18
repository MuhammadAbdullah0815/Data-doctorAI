import { AlertTriangle, Info, ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Warning } from "@/lib/types";

const ICONS = {
  info: Info,
  warning: AlertTriangle,
  high: ShieldAlert,
} as const;

const STYLES = {
  info: "border-accent/20 bg-accent/5 text-accent",
  warning: "border-warning/25 bg-warning/5 text-amber-700 dark:text-amber-300",
  high: "border-destructive/25 bg-destructive/5 text-destructive",
} as const;

export function WarningList({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) {
    return (
      <div className="rounded-xl border border-success/20 bg-success/5 p-4 text-sm text-success">
        No data quality warnings detected in the sampled rows.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {warnings.map((warning, index) => {
        const Icon = ICONS[warning.severity] ?? Info;
        return (
          <div
            key={`${warning.code}-${warning.column ?? index}`}
            className={cn(
              "flex items-start gap-3 rounded-xl border p-3 text-sm",
              STYLES[warning.severity] ?? STYLES.info,
            )}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">{warning.message}</p>
              <p className="mt-0.5 text-[11px] uppercase tracking-wider opacity-70">
                {warning.code.replace(/_/g, " ")}
                {warning.column ? ` · ${warning.column}` : ""}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
