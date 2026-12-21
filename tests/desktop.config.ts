import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '.', testMatch: '*.spec.ts', workers: 1, timeout: 45000,
  testIgnore: ['**/screen-reader/**', '**/terminal-soak/**', 'managed-runtime-desktop.spec.ts', '*-managed.spec.ts', '*-packaged.spec.ts'],
  outputDir: '../test-results', reporter: 'list',
})
