import { defineConfig } from '@playwright/test'

/** Long terminal workloads run separately from ordinary desktop and release suites. */
export default defineConfig({
  testDir: './terminal-soak', testMatch: '*.spec.ts', workers: 1,
  outputDir: '../test-results/terminal-soak', reporter: 'list', retries: 0,
  expect: { timeout: 10_000 },
  use: { actionTimeout: 10_000, navigationTimeout: 30_000 },
})
