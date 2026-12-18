import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { WorkflowStage } from "@/lib/types";

const mocks = vi.hoisted(() => {
  const mutate = vi.fn(
    (payload: {
      onProgress?: (progress: { loaded: number; total: number; percent: number }) => void;
    }) => {
      payload.onProgress?.({ loaded: 512, total: 1024, percent: 50 });
    },
  );
  return { mutate };
});

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/hooks/use-projects", () => ({
  useProject: () => ({ data: undefined }),
}));

vi.mock("@/hooks/use-datasets", () => ({
  useLatestDataset: () => ({ data: { version: null, profile: null }, isLoading: false }),
  useProjectDatasets: () => ({ data: { items: [] } }),
  usePreview: () => ({ data: undefined, isLoading: false }),
  useUploadDataset: () => ({ mutate: mocks.mutate, isPending: false }),
}));

import { UploadStage } from "./upload-stage";

const stage: WorkflowStage = {
  id: 2,
  key: "upload",
  title: "Data upload",
  position: 2,
  description: "Upload a dataset",
  status: "ready",
  prerequisites_met: true,
  missing_prerequisites: [],
  config: {},
  approved_at: null,
  latest_run: null,
  updated_at: null,
};

describe("UploadStage", () => {
  it("shows byte progress while uploading", async () => {
    const user = userEvent.setup();
    const { container } = render(<UploadStage projectId="1" stage={stage} />);

    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    await user.upload(
      input as HTMLInputElement,
      new File(["a,b\n1,2"], "churn.csv", { type: "text/csv" }),
    );
    expect(screen.getByText("churn.csv")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /upload and profile/i }));

    expect(mocks.mutate).toHaveBeenCalledOnce();
    const payload = mocks.mutate.mock.calls[0][0];
    expect(payload.onProgress).toBeTypeOf("function");
    expect(await screen.findByText("50%")).toBeInTheDocument();
    expect(screen.getByText("Uploading churn.csv...")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });
});
