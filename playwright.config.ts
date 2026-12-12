import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.MIST_E2E_URL ?? "http://localhost:3100";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    channel: process.env.MIST_E2E_BROWSER || undefined,
  },
  webServer: process.env.MIST_E2E_URL ? undefined : {
    command: "npm run dev -- --port 3100",
    url: baseURL,
    timeout: 120_000,
    env: { MIST_DATA_DIR: ".mist-data/e2e", DATABASE_URL: "" },
  },
});
