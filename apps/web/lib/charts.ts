import type { PlotlyFigure, ProfileColumn } from "./types";

function baseLayout(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    margin: { l: 100, r: 20, t: 20, b: 42 },
    showlegend: false,
    ...extra,
  };
}

export function missingValuesChart(columns: ProfileColumn[]): PlotlyFigure {
  const withMissing = columns
    .filter((column) => column.stats.missing > 0)
    .sort((a, b) => b.stats.missing_pct - a.stats.missing_pct)
    .slice(0, 15);
  return {
    data: [
      {
        type: "bar",
        orientation: "h",
        y: withMissing.map((column) => column.name).reverse(),
        x: withMissing.map((column) => column.stats.missing_pct).reverse(),
        marker: { color: "#f59e0b" },
        text: withMissing.map((column) => `${column.stats.missing_pct}%`).reverse(),
        textposition: "outside",
        hovertemplate: "%{y}: %{x}% missing<extra></extra>",
      },
    ],
    layout: baseLayout({
      margin: { l: 150, r: 50, t: 10, b: 40 },
      xaxis: { title: { text: "Missing %" }, range: [0, 100] },
      yaxis: { automargin: true },
    }),
  };
}

export function topValuesChart(column: ProfileColumn): PlotlyFigure {
  const values = column.stats.top_values.slice(0, 10);
  return {
    data: [
      {
        type: "bar",
        x: values.map((item) => item.value),
        y: values.map((item) => item.count),
        marker: { color: "#0d9488" },
        hovertemplate: "%{x}: %{y}<extra></extra>",
      },
    ],
    layout: baseLayout({
      margin: { l: 48, r: 20, t: 10, b: 90 },
      xaxis: { tickangle: -30, automargin: true },
      yaxis: { title: { text: "Count" } },
    }),
  };
}

export function classDistributionChart(
  distribution: Record<string, unknown>,
): PlotlyFigure | null {
  const counts = distribution?.counts as Record<string, number> | undefined;
  if (!counts) return null;
  const entries = Object.entries(counts);
  return {
    data: [
      {
        type: "bar",
        x: entries.map(([label]) => label),
        y: entries.map(([, count]) => count),
        marker: { color: ["#0d9488", "#0ea5e9", "#f59e0b", "#ef4444", "#8b5cf6"] },
        text: entries.map(([, count]) => count.toLocaleString()),
        textposition: "outside",
        hovertemplate: "%{x}: %{y}<extra></extra>",
      },
    ],
    layout: baseLayout({
      margin: { l: 48, r: 20, t: 10, b: 50 },
      xaxis: { automargin: true },
      yaxis: { title: { text: "Count" } },
    }),
  };
}

export function correlationHeatmap(
  correlations: Record<string, Record<string, number | null>>,
): PlotlyFigure | null {
  const labels = Object.keys(correlations);
  if (labels.length < 2) return null;
  const z = labels.map((row) => labels.map((column) => correlations[row]?.[column] ?? 0));
  return {
    data: [
      {
        type: "heatmap",
        z,
        x: labels,
        y: labels,
        zmin: -1,
        zmax: 1,
        colorscale: [
          [0, "#2563eb"],
          [0.5, "#f8fafc"],
          [1, "#dc2626"],
        ],
        hovertemplate: "%{y} × %{x}: %{z:.3f}<extra></extra>",
        colorbar: { thickness: 10, len: 0.75 },
      },
    ],
    layout: baseLayout({
      margin: { l: 110, r: 30, t: 10, b: 110 },
      xaxis: { tickangle: -40, automargin: true },
      yaxis: { automargin: true },
    }),
  };
}
