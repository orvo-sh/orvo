import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'capture',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // The first capture also waits for Vite's cold start.
  timeout: 90000,
  reporter: 'list',
  outputDir: 'node_modules/.cache/capture-results',
  use: {
    baseURL: 'http://127.0.0.1:4180',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    locale: 'en-GB',
    timezoneId: 'Africa/Harare',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROME_PATH ??
        (process.platform === 'darwin'
          ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
          : undefined)
    }
  },
  webServer: {
    command: 'pnpm exec vite',
    url: 'http://127.0.0.1:4180',
    reuseExistingServer: !process.env.CI,
    timeout: 120000
  }
});
