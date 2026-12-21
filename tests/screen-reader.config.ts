import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'

export default defineConfig({
  testDir: './screen-reader', testMatch: ['terminal.spec.ts', 'editor.spec.ts'], workers: 1, timeout: 240_000,
  outputDir: resolve(process.env.ROVE_TEST_SCREEN_READER_ARTIFACTS ?? '.artifacts/terminal-screen-reader/unconfigured', 'test-results'),
  reporter: 'list',
})
