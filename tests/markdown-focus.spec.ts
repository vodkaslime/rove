import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import type * as fixture from '../packages/editor/test/fixtures/markdown-focus.js'

declare global { interface Window { roveMarkdownFocus: typeof fixture } }
test.use({ channel: 'chrome' })
let script: string
test.beforeAll(async () => {
  script = (await build({ entryPoints: [resolve('packages/editor/test/fixtures/markdown-focus.ts')], bundle: true, write: false,
    format: 'iife', globalName: 'roveMarkdownFocus' })).outputFiles[0]!.text
})
test.beforeEach(async ({ page }) => {
  await page.setContent('<!doctype html><html><body><button id="outside">Outside editor</button></body></html>')
  await page.addScriptTag({ content: script }); await page.evaluate(() => window.roveMarkdownFocus.create())
})
test.afterEach(async ({ page }) => { await page.evaluate(() => window.roveMarkdownFocus.destroy()) })

test('focus feedback preserves browser selections before selectionchange and replacement remains undoable', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  const content = page.locator('.cm-content').first(), original = 'First draft rejected by the filesystem.'
  await content.click(); await page.getByRole('button', { name: 'Outside editor' }).click()
  const selection = await page.evaluate(() => window.roveMarkdownFocus.focusAndSelect(0))
  await test.info().attach('focus-selection', { body: JSON.stringify(selection), contentType: 'application/json' })
  expect(selection).toEqual({ before: original, afterMicrotask: original })
  await expect.poll(() => page.evaluate(() => window.roveMarkdownFocus.snapshot(0))).toMatchObject({ from: 0, to: original.length, selection: original })
  await page.keyboard.insertText('Replacement after focus. 中文内容。')
  await expect(content).toHaveText('Replacement after focus. 中文内容。')
  await content.press('Control+z'); await expect(content).toHaveText(original)
  await page.getByRole('button', { name: 'Outside editor' }).click()
  await content.fill('Filled after focus.'); await expect(content).toHaveText('Filled after focus.')
  expect((await page.evaluate(() => window.roveMarkdownFocus.snapshot(1))).text).toBe('Independent peer selection.')
  expect(errors).toEqual([])
})

test('keyboard and pointer formatting retain the owning editor selection across toolbar focus and withdrawal', async ({ page }) => {
  const content = page.locator('.cm-content').first(), second = page.locator('.cm-content').nth(1)
  const toolbar = page.getByRole('toolbar', { name: 'Text formatting', exact: true })
  await content.click(); await content.press('Control+a')
  await expect(toolbar).toBeVisible(); await content.press('Alt+F10')
  const bold = toolbar.getByRole('button', { name: 'Bold selection', exact: true })
  await expect(bold).toBeFocused(); await page.keyboard.press('Enter')
  await expect(content).toHaveText('**First draft rejected by the filesystem.**')
  await expect(content).toBeFocused(); await content.press('Control+z')
  await content.press('Control+a'); await expect(toolbar).toBeVisible()
  await toolbar.getByRole('button', { name: 'Italic selection', exact: true }).click()
  await expect(content).toHaveText('*First draft rejected by the filesystem.*')
  await content.press('Control+z'); await content.press('Control+a'); await content.press('Alt+F10')
  await expect(toolbar.getByRole('button', { name: 'Bold selection', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Outside editor' }).click(); await expect(toolbar).toHaveCount(0)
  await second.click(); await second.press('Control+a'); await expect(toolbar).toBeVisible()
  await toolbar.getByRole('button', { name: 'Bold selection', exact: true }).click()
  await expect(second).toHaveText('**Independent peer selection.**')
  await expect(content).toHaveText('First draft rejected by the filesystem.')
})
