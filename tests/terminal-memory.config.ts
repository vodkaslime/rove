import { defineConfig } from '@playwright/test'

/** Fixed-setting memory collection is separate from the varied-setting sustained workload. */
export default defineConfig({
  testDir: './terminal-memory', testMatch: 'terminal-memory.spec.ts', workers: 1,
  outputDir: '../test-results/terminal-memory', reporter: 'list', retries: 0,
  expect: { timeout: 10_000 }, use: { actionTimeout: 10_000, navigationTimeout: 30_000 },
})
