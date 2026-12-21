import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import type { fixture } from '../packages/editor/test/fixtures/editor-completion-lifetime.js'

declare global {
  interface Window {
    roveCompletionFixture: { fixture: typeof fixture }
    completionFixture: ReturnType<typeof fixture>
  }
}

test.use({ channel: 'chrome' })

const bundle = () => build({ entryPoints: [resolve('packages/editor/test/fixtures/editor-completion-lifetime.ts')],
  bundle: true, write: false, format: 'iife', globalName: 'roveCompletionFixture' })

test('active completion still applies suggestions and reports live provider errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setContent('<!doctype html><html><body></body></html>')
  await page.clock.install()
  await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  await page.evaluate(() => { window.completionFixture = window.roveCompletionFixture.fixture(); window.completionFixture.type() })
  await page.clock.runFor(200)
  await page.evaluate(() => { window.completionFixture.settle(0); window.completionFixture.settle(1) })
  await page.clock.runFor(200)
  expect(await page.evaluate(() => window.completionFixture.accept())).toBe(true)
  expect((await page.evaluate(() => window.completionFixture.snapshot())).text).toBe('Old document result')
  await page.evaluate(() => { window.completionFixture.destroy(); window.completionFixture = window.roveCompletionFixture.fixture(); window.completionFixture.type() })
  await page.clock.runFor(200)
  await page.evaluate(() => window.completionFixture.settle(0, true))
  expect((await page.evaluate(() => window.completionFixture.snapshot())).errors).toEqual(['Error: Retired completion failed'])
  expect(errors).toEqual([])
  await page.evaluate(() => window.completionFixture.destroy())
})

for (const mode of ['replace', 'remove', 'destroy', 'same-editor'] as const) {
  for (const stage of ['typing-delay', 'pending-query', 'accept-delay'] as const) {
    test(`completion ${stage} retires on ${mode} without touching the next editor state`, async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.stack || error.message))
      await page.setContent('<!doctype html><html><body></body></html>')
      await page.clock.install()
      await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
      await page.evaluate(() => { window.completionFixture = window.roveCompletionFixture.fixture(); window.completionFixture.type() })
      if (stage !== 'typing-delay') {
        await page.clock.runFor(200)
        expect((await page.evaluate(() => window.completionFixture.snapshot())).queries).toBe(2)
      }
      if (stage === 'accept-delay') await page.evaluate(() => window.completionFixture.settle(0))
      await page.evaluate(mode => window.completionFixture.retire(mode), mode)
      if (stage === 'pending-query') {
        await page.evaluate(() => { window.completionFixture.settle(0); window.completionFixture.settle(1, true) })
      }
      await page.clock.runFor(400)
      const result = await page.evaluate(() => window.completionFixture.snapshot())
      expect(errors).toEqual([])
      expect(result.errors).toEqual([])
      expect(result.staleDispatches).toBe(0)
      expect(result.queries).toBe(stage === 'typing-delay' ? 0 : 2)
      expect(result.aborted).toBe(stage === 'typing-delay' ? 0 : 2)
      expect(result.contextsAborted.every(Boolean)).toBe(true)
      if (mode === 'replace') expect(result.text).toBe('Replacement text')
      if (mode === 'same-editor') expect(result.status).toBeNull()
      await page.evaluate(() => window.completionFixture.destroy())
    })
  }
}
