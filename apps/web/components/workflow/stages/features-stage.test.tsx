import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { WorkflowStage } from "@/lib/types";

const mocks = vi.hoisted(() => {
  const mutate = vi.fn(
    (
      _payload: unknown,
      options?: {
        onSuccess?: () => void;
        onError?: (error: unknown) => void;
      },
    ) => options?.onSuccess?.(),
  );
  const suggestion = {
    dataset_version_id: 7,
    target_column: "churn",
    task_type: "classification",
    features: [
      { name: "age", kind: "numeric" as const },
      { name: "contract_type", kind: "categorical" as const },
      {
        name: "signup_date",
        kind: "datetime" as const,
        date_parts: ["year", "month", "day_of_week"],
      },
    ],
    ignored_columns: [{ name: "customer_id", reason: "Identifier-like column" }],
    preprocessing: {
      numeric_imputation: "median",
      categorical_imputation: "most_frequent",
      scaling: "standard",
      encoding: "onehot",
      max_categories: 30,
      feature_selection: {
        method: "none",
        k: 20,
        variance_threshold: 0,
        estimator: "linear",
      },
    },
    warnings: [],
  };
  return {
    mutate,
    suggestion,
    success: vi.fn(),
    error: vi.fn(),
  };
});

vi.mock("sonner", () => ({
  toast: {
    success: mocks.success,
    error: mocks.error,
  },
}));

vi.mock("@/hooks/use-datasets", () => ({
  useLatestDataset: () => ({
    data: {
      version: {
        id: 7,
        dataset_id: 2,
        version_number: 2,
        original_filename: "churn.csv",
        rows: 360,
        columns: 10,
        file_size: 1024,
        sha256: "abc",
        created_at: "2026-01-01T00:00:00Z",
      },
    },
    isLoading: false,
  }),
}));

vi.mock("@/hooks/use-ml", () => ({
  useFeatureSuggestions: () => ({ data: mocks.suggestion, isLoading: false }),
  useLatestFeatures: () => ({ data: { feature_config: null } }),
  useCreateFeatures: () => ({ mutate: mocks.mutate, isPending: false }),
}));

import { FeaturesStage } from "./features-stage";

const stage: WorkflowStage = {
  id: 5,
  key: "features",
  title: "Feature preparation",
  position: 5,
  description: "Configure features",
  status: "ready",
  prerequisites_met: true,
  missing_prerequisites: [],
  config: {},
  approved_at: null,
  latest_run: null,
  updated_at: null,
};

describe("FeaturesStage", () => {
  it("saves date components and feature selection settings", async () => {
    const user = userEvent.setup();
    render(<FeaturesStage projectId="1" stage={stage} />);

    expect(await screen.findByText("signup_date")).toBeInTheDocument();
    expect(screen.getByText("Date feature, 3 components")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quarter" }));

    const selectionGroup = screen.getByText("Feature selection").closest("div");
    expect(selectionGroup).not.toBeNull();
    const selectionSelect = within(selectionGroup as HTMLElement).getByRole("combobox");
    await user.selectOptions(selectionSelect, "select_k_best");

    const keepInput = screen.getByRole("spinbutton");
    fireEvent.change(keepInput, { target: { value: "6" } });

    await user.click(screen.getByRole("button", { name: /save feature configuration/i }));

    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledOnce());
    const payload = mocks.mutate.mock.calls[0][0] as {
      dataset_version_id: number;
      config: {
        features: { name: string; date_parts?: string[] }[];
        preprocessing: {
          feature_selection: { method: string; k: number };
        };
      };
    };
    const dateFeature = payload.config.features.find(
      (feature) => feature.name === "signup_date",
    );
    expect(payload.dataset_version_id).toBe(7);
    expect(dateFeature?.date_parts).toContain("quarter");
    expect(payload.config.preprocessing.feature_selection.method).toBe("select_k_best");
    expect(payload.config.preprocessing.feature_selection.k).toBe(6);
    expect(mocks.success).toHaveBeenCalledWith("Feature configuration saved");
  });

  it("prevents removing the last date component", async () => {
    const user = userEvent.setup();
    render(<FeaturesStage projectId="1" stage={stage} />);

    const quarter = await screen.findByRole("button", { name: "Quarter" });
    await user.click(quarter);
    expect(quarter).toHaveAttribute("aria-pressed", "true");

    await user.click(quarter);
    expect(quarter).toHaveAttribute("aria-pressed", "false");

    const year = screen.getByRole("button", { name: "Year" });
    const month = screen.getByRole("button", { name: "Month" });
    const dayOfWeek = screen.getByRole("button", { name: "Day of week" });
    await user.click(month);
    await user.click(dayOfWeek);

    expect(year).toBeDisabled();
    expect(year).toHaveAttribute("aria-pressed", "true");
  });
});
