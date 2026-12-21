import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import type { fixture } from '../packages/editor/test/fixtures/source-scroll.js'

declare global { interface Window {
  roveScrollFixture: { fixture: typeof fixture }
  sourceScrollFixture: ReturnType<typeof fixture>
} }
test.use({ channel: 'chrome' })
let script: string
test.beforeAll(async () => {
  script = (await build({ entryPoints: [resolve('packages/editor/test/fixtures/source-scroll.ts')], bundle: true, write: false,
    external: ['rove:markdown-technical-worker'], format: 'iife', globalName: 'roveScrollFixture' })).outputFiles[0]!.text
})
for (const bom of [true, false]) test(`source restoration keeps the partially visible paragraph through remount and layout changes (BOM ${bom})`, async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await page.setContent('<!doctype html><html><body></body></html>'); await page.addScriptTag({ content: script })
  await page.evaluate(bom => { window.sourceScrollFixture = window.roveScrollFixture.fixture(bom) }, bom)
  try {
    await page.evaluate(() => window.sourceScrollFixture.frames())
    const headingHeight = (await page.evaluate(() => window.sourceScrollFixture.snapshot())).headings[0]!
    await page.locator('.cm-scroller').hover(); await page.mouse.wheel(0, 680)
    await expect.poll(() => page.locator('.cm-scroller').evaluate(node => node.scrollTop)).toBeGreaterThan(550)
    await page.evaluate(() => window.sourceScrollFixture.frames())
    const saved = await page.evaluate(() => window.sourceScrollFixture.save())
    const before = await page.evaluate(() => window.sourceScrollFixture.snapshot())
    let checkpoint = (await page.evaluate(() => window.sourceScrollFixture.evidence())).length
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const action of ['remount', 'hide', 'move', 'detach'] as const) {
        await page.evaluate(action => window.sourceScrollFixture[action](), action)
        const current = await page.evaluate(() => window.sourceScrollFixture.snapshot())
        expect(current.anchor?.position, `${action} cycle ${cycle}`).toBe(saved.position)
        expect(current.anchor?.yMargin).toBeCloseTo(saved.yMargin, 0)
        const timeline = await page.evaluate(() => window.sourceScrollFixture.evidence())
        // A later correction must not hide an earlier frame that scrolled the
        // retained paragraph entirely above the pane during restoration.
        const tops = timeline.slice(checkpoint).map(value => (value as { top: number }).top)
        expect(Math.max(...tops), `${action} transient overshoot in cycle ${cycle}`).toBeLessThanOrEqual(before.top + 1)
        const heights = timeline.slice(checkpoint).flatMap(value => (value as { headings: number[] }).headings).filter(value => value > 0)
        for (const height of heights) expect(height, `${action} must retain heading geometry outside the visible range`).toBeCloseTo(headingHeight, 0)
        checkpoint = timeline.length
      }
    }
    // An explicit user movement replaces the saved navigation normally.
    await page.locator('.cm-scroller').hover(); await page.mouse.wheel(0, 400)
    await expect.poll(async () => (await page.evaluate(() => window.sourceScrollFixture.snapshot())).anchor?.position).toBeGreaterThan(saved.position)
    expect(errors).toEqual([])
  } finally {
    await mkdir(test.info().outputPath(), { recursive: true })
    await writeFile(test.info().outputPath('timeline.json'), JSON.stringify(await page.evaluate(() => window.sourceScrollFixture.evidence()), null, 2))
    await page.evaluate(() => window.sourceScrollFixture.destroy())
  }
})
