import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

const repoRoot = path.resolve(__dirname, "../..");
const python = path.join(repoRoot, ".venv", "Scripts", "python.exe");
const apiUrl = "http://127.0.0.1:8010";
const webUrl = "http://127.0.0.1:3100";
const databaseUrl = `sqlite:///${path
  .join(repoRoot, "services", "api", "data", "e2e.db")
  .replace(/\\/g, "/")}`;
const storageDir = path.join(repoRoot, "storage-e2e").replace(/\\/g, "/");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  timeout: 180_000,
  expect: {
    timeout: 30_000,
  },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: `"${python}" -m uvicorn app.main:app --host 127.0.0.1 --port 8010`,
      cwd: path.join(repoRoot, "services", "api"),
      url: `${apiUrl}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ENVIRONMENT: "test",
        DEV_MODE: "false",
        SECRET_KEY: "e2e-only-secret-key-not-for-production",
        DATABASE_URL: databaseUrl,
        STORAGE_DIR: storageDir,
        FRONTEND_ORIGIN: webUrl,
      },
    },
    {
      command: "npm run dev -- --port 3100",
      cwd: __dirname,
      url: webUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        API_PROXY_TARGET: apiUrl,
      },
    },
  ],
});
