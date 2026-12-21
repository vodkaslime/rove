import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'

export default defineConfig({
  testDir: './input-method', testMatch: '*.native.ts', workers: 1, timeout: 120000,
  outputDir: resolve(process.env.ROVE_TEST_INPUT_METHOD_ARTIFACTS ?? '.artifacts/editor-input-method/unconfigured', 'test-results'),
  reporter: 'list',
})
