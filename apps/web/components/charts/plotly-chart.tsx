"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";
import type { PlotlyFigure } from "@/lib/types";

export function PlotlyChart({
  figure,
  height = 320,
  className,
}: {
  figure: PlotlyFigure;
  height?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    let plot: typeof import("plotly.js-dist-min").default | null = null;
    const element = ref.current;

    async function render() {
      if (!element) return;
      const plotlyModule = await import("plotly.js-dist-min");
      plot = plotlyModule.default;
      if (cancelled || !element) return;

      const styles = getComputedStyle(document.body);
      const foreground = styles.color;
      const muted = getComputedStyle(document.documentElement)
        .getPropertyValue("--muted-foreground")
        .trim();
      const gridColor =
        resolvedTheme === "dark" ? "rgba(148,163,184,0.16)" : "rgba(100,116,139,0.16)";

      const layout = {
        autosize: true,
        height,
        margin: { l: 48, r: 20, t: 20, b: 42 },
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: {
          family:
            'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          size: 11,
          color: foreground,
        },
        xaxis: {
          gridcolor: gridColor,
          zerolinecolor: gridColor,
          tickfont: { color: foreground },
          titlefont: { color: muted || foreground },
        },
        yaxis: {
          gridcolor: gridColor,
          zerolinecolor: gridColor,
          tickfont: { color: foreground },
          titlefont: { color: muted || foreground },
        },
        ...figure.layout,
      };

      await plot.react(element, figure.data, layout, {
        responsive: true,
        displaylogo: false,
        modeBarButtonsToRemove: [
          "lasso2d",
          "select2d",
          "autoScale2d",
          "toggleSpikelines",
        ],
      });
    }

    render();
    return () => {
      cancelled = true;
      if (plot && element) {
        plot.purge(element);
      }
    };
  }, [figure, height, resolvedTheme]);

  return <div ref={ref} className={cn("w-full", className)} style={{ height }} />;
}
