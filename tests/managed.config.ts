import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.', testMatch: ['managed-runtime-desktop.spec.ts', '*-managed.spec.ts'], workers: 1, timeout: 180_000,
  outputDir: '../test-results/managed', reporter: 'list',
})
