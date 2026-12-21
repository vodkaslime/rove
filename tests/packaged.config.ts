import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.', testMatch: '*-packaged.spec.ts', workers: 1, timeout: 300_000,
  outputDir: '../test-results/packaged', reporter: 'list',
})
