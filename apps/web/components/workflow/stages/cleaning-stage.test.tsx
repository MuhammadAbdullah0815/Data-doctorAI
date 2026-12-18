import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WorkflowStage } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  undo: vi.fn(),
  restore: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: mocks.success,
    error: mocks.error,
    info: vi.fn(),
  },
}));

vi.mock("@/hooks/use-datasets", () => ({
  useLatestDataset: () => ({
    data: {
      version: {
        id: 3,
        dataset_id: 2,
        version_number: 3,
        original_filename: "churn-cleaned.csv",
        rows: 350,
        columns: 9,
        file_size: 2048,
        sha256: "abc",
        parent_version_id: 1,
        created_by_run_id: 12,
        created_at: "2026-01-03T00:00:00Z",
      },
      profile: {
        shape: { rows: 350, columns: 9 },
        columns: [
          {
            name: "churn",
            dtype: "object",
            missing: 0,
            unique: 2,
            sample_values: ["yes", "no"],
          },
        ],
        warnings: [],
      },
    },
    isLoading: false,
  }),
  useProjectDatasets: () => ({
    data: {
      items: [
        {
          id: 2,
          name: "churn.csv",
          status: "ready",
          latest_version_id: 3,
          versions: [
            {
              id: 3,
              version_number: 3,
              original_filename: "churn-cleaned.csv",
              row_count: 350,
              column_count: 9,
              created_at: "2026-01-03T00:00:00Z",
              status: "ready",
              parent_version_id: 2,
              created_by_run_id: 12,
            },
            {
              id: 2,
              version_number: 2,
              original_filename: "churn-restored.csv",
              row_count: 360,
              column_count: 10,
              created_at: "2026-01-02T00:00:00Z",
              status: "ready",
              parent_version_id: 1,
              created_by_run_id: 11,
            },
            {
              id: 1,
              version_number: 1,
              original_filename: "churn.csv",
              row_count: 360,
              column_count: 10,
              created_at: "2026-01-01T00:00:00Z",
              status: "ready",
              parent_version_id: null,
              created_by_run_id: 1,
            },
          ],
        },
      ],
    },
  }),
}));

vi.mock("@/hooks/use-ml", () => ({
  useCleaningSuggestions: () => ({
    data: { target_column: "churn", suggestions: [] },
  }),
  useCleaningHistory: () => ({
    data: {
      items: [
        {
          run_id: 12,
          run_number: 2,
          kind: "clean" as const,
          status: "completed",
          created_at: "2026-01-03T00:00:00Z",
          finished_at: "2026-01-03T00:00:01Z",
          input_version: {
            id: 2,
            dataset_id: 2,
            version_number: 2,
            original_filename: "churn-restored.csv",
            row_count: 360,
            column_count: 10,
            parent_version_id: 1,
            created_at: "2026-01-02T00:00:00Z",
          },
          output_version: {
            id: 3,
            dataset_id: 2,
            version_number: 3,
            original_filename: "churn-cleaned.csv",
            row_count: 350,
            column_count: 9,
            parent_version_id: 2,
            created_at: "2026-01-03T00:00:00Z",
          },
          operations: [
            {
              id: 20,
              type: "fill_missing",
              column: "age",
              params: { strategy: "median" },
              rows_affected: 10,
              sequence: 1,
            },
          ],
          rows_affected: 10,
          undoable: true,
        },
        {
          run_id: 11,
          run_number: 1,
          kind: "undo" as const,
          status: "completed",
          created_at: "2026-01-02T00:00:00Z",
          finished_at: "2026-01-02T00:00:01Z",
          input_version: null,
          output_version: null,
          operations: [],
          rows_affected: 0,
          undoable: false,
        },
      ],
    },
  }),
  usePreviewCleaning: () => ({ mutate: vi.fn(), isPending: false }),
  useApplyCleaning: () => ({ mutate: vi.fn(), isPending: false }),
  useUndoCleaning: () => ({ mutate: mocks.undo, isPending: false }),
  useRestoreCleaningVersion: () => ({ mutate: mocks.restore, isPending: false }),
}));

import { CleaningStage } from "./cleaning-stage";

const stage: WorkflowStage = {
  id: 4,
  key: "cleaning",
  title: "Data cleaning",
  position: 4,
  description: "Clean the dataset",
  status: "completed",
  prerequisites_met: true,
  missing_prerequisites: [],
  config: {},
  approved_at: "2026-01-03T00:00:00Z",
  latest_run: null,
  updated_at: null,
};

describe("CleaningStage history", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("undoes the latest cleaning run and restores older versions", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<CleaningStage projectId="1" stage={stage} />);

    expect(await screen.findByText("Cleaning history")).toBeInTheDocument();
    expect(screen.getByText("Cleaning applied · run 2")).toBeInTheDocument();
    expect(screen.getByText("Cleaning undone · run 1")).toBeInTheDocument();
    expect(screen.getByText("Current")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(mocks.undo).toHaveBeenCalledWith(12, expect.any(Object));

    const restoreButtons = screen.getAllByRole("button", { name: "Restore" });
    expect(restoreButtons).toHaveLength(2);
    await user.click(restoreButtons[0]);
    expect(mocks.restore).toHaveBeenCalledWith(2, expect.any(Object));
  });
});
