import { defineConfig } from '@playwright/test'
import { isAbsolute, join, resolve } from 'node:path'
import { liveConfiguration } from './configuration.mjs'

const configuration = liveConfiguration(process.env)
const output = process.env.ROVE_QUALITY_OUTPUT ?? resolve(import.meta.dirname, '../../.artifacts/real-model-results')
if (!isAbsolute(output)) throw new Error('ROVE_QUALITY_OUTPUT must be an absolute evidence directory.')
export default defineConfig({
  testDir: '.', testMatch: '*.live.ts', workers: 1, retries: 0, maxFailures: 1,
  repeatEach: configuration.repetitions, timeout: 900000,
  outputDir: join(output, 'results'),
  reporter: [['list'], ['json', { outputFile: join(output, 'report.json') }]],
  use: { trace: 'off', video: 'off' },
})
