import path from "node:path";

import { expect, test } from "@playwright/test";

const sampleCsv = path.resolve(__dirname, "../../../sample_data/customer_churn.csv");

test("registers, creates a project, and uploads a dataset", async ({ page }) => {
  const stamp = Date.now();
  const email = `e2e-${stamp}@example.com`;
  const projectName = `E2E Churn ${stamp}`;

  await page.goto("/register");
  await page.getByLabel("Name").fill("E2E Analyst");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("e2e-password-123");
  await page.getByLabel("Confirm password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });

  await page.goto("/projects");
  await page.getByRole("main").getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Project name").fill(projectName);
  await page.getByLabel("Description").fill("End-to-end smoke test");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/\d+$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: projectName })).toBeVisible();

  await page.getByRole("link", { name: "Upload or manage data" }).click();
  await expect(page).toHaveURL(/\/workspace\/upload$/, { timeout: 90_000 });
  await page.locator('input[type="file"]').setInputFiles(sampleCsv);
  await page.getByRole("button", { name: "Upload and profile" }).click();
  await expect(page.getByText("Validated", { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText("customer_churn.csv").first()).toBeVisible();
});
