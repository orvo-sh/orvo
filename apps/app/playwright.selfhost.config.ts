import { defineConfig, devices } from "@playwright/test";

/**
 * Runs against a self-hosted stack that is already up, from a fresh installation:
 *   SELFHOST_ORIGIN=http://localhost:3000 pnpm --filter app test:selfhost
 */
export default defineConfig({
  testDir: "tests/selfhost",
  forbidOnly: !!process.env.CI,
  workers: 1,
  reporter: "list",
  outputDir: "test-results/selfhost",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.SELFHOST_ORIGIN ?? "http://localhost:3000",
    ignoreHTTPSErrors: true,
    // Headless Chromium in CI refuses the clipboard unless it is granted.
    permissions: ["clipboard-read", "clipboard-write"],
    trace: "retain-on-failure",
    launchOptions: {
      executablePath:
        process.env.CI || process.env.PLAYWRIGHT_CHROME_PATH
          ? undefined
          : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    },
  },
});
