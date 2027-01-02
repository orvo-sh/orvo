import { defineConfig, devices } from "@playwright/test";
import { TEST_APP_ORIGIN } from "./tests/helpers/app-server";

const chromeOptions = {
  ...devices["Desktop Chrome"],
  launchOptions: {
    executablePath:
      process.env.CI || process.env.PLAYWRIGHT_CHROME_PATH
        ? undefined
        : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  },
};

export default defineConfig({
  testDir: "tests",
  testMatch: /(.+\.)?(test|spec)\.[jt]s/,
  testIgnore: [
    "tests/unit/**",
    "tests/integration/**",
    "tests/helpers/**",
    "tests/setup/**",
    "tests/selfhost/**",
  ],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Keep one CI retry for its trace, but a retry-only pass still fails CI.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  workers: 1,
  reporter: "html",
  use: {
    baseURL: TEST_APP_ORIGIN,
    trace: "on-first-retry",
  },
  globalSetup: "./tests/setup/global-e2e-setup.ts",
  globalTeardown: "./tests/setup/global-e2e-teardown.ts",
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: chromeOptions,
    },
    {
      name: "chromium",
      dependencies: ["setup"],
      use: chromeOptions,
    },
  ],
});
