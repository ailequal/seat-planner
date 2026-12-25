import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against the production image, never the development
 * server. `just e2e` starts the application and the test container, which
 * reaches it at the address below.
 *
 * https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: "./e2e",
  // `just perf` sets PERF and runs the measurements in place of the tests.
  // `just screenshots` sets SHOTS and takes the pictures of the help.
  testMatch: process.env.PERF
    ? /.*\.perf\.ts/
    : process.env.SHOTS
      ? /.*\.shots\.ts/
      : /.*\.spec\.ts/,
  outputDir: "./test-results",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
});
