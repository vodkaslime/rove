import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import type { fixture } from '../packages/editor/test/fixtures/editor-localization.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global { interface Window {
  roveLocalization: { fixture: typeof fixture }
  localization: ReturnType<typeof fixture>
} }
test.use({ channel: 'chrome' })
for (const entrypoint of ['esm', 'cjs'] as const) test.describe(entrypoint, () => {
let script: string
test.beforeAll(async () => {
  const require = createRequire(resolve('packages/editor/package.json'))
  const result = await build({ entryPoints: [resolve('packages/editor/test/fixtures/editor-localization.ts')], bundle: true, write: false, format: 'iife', globalName: 'roveLocalization', metafile: true,
    plugins: entrypoint === 'cjs' ? [{ name: 'original-cjs-entrypoints', setup(builder) {
      builder.onResolve({ filter: /^@codemirror\// }, args => ({ path: require.resolve(args.path) }))
    } }] : [],
  })
  const inputs = Object.keys(result.metafile.inputs).filter(path => /@codemirror\/(?:view|search|autocomplete|language)\/dist\/index\./.test(path))
  expect(inputs).toHaveLength(4)
  expect(inputs.every(path => path.endsWith(entrypoint === 'cjs' ? '.cjs' : '.js'))).toBe(true)
  script = result.outputFiles[0]!.text
})
test.beforeEach(async ({ page }) => { await page.setContent('<!doctype html><html><body></body></html>'); await page.addScriptTag({ content: script }) })
test.afterEach(async ({ page }) => {
  await test.info().attach('original-editor-state', { body: JSON.stringify(await page.evaluate(() => window.localization?.snapshot())), contentType: 'application/json' })
  await page.evaluate(() => window.localization?.destroy())
})

test('resizing an open completion list keeps its selected choice reachable without replacing or querying again', async ({ page }) => {
  await page.evaluate(() => { window.localization = window.roveLocalization.fixture(false, false, true); window.localization.complete() })
  const menu = page.getByRole('listbox', { name: 'Completions', exact: true }), text = page.locator('.cm-content')
  await expect(menu).toBeVisible(); await text.press('ArrowUp')
  const selected = menu.getByRole('option', { selected: true }); await expect(selected).toHaveText('choice29')
  const retained = await menu.evaluateHandle(node => ({ menu: node, selected: node.querySelector('[aria-selected=true]')! }))
  const before = await page.evaluate(() => window.localization.snapshot())
  const shrink = await page.addStyleTag({ content: '.cm-tooltip-autocomplete > ul { max-height: 48px !important; }' })
  const reachable = () => selected.evaluate(node => {
    const box = node.getBoundingClientRect(), list = node.parentElement!.getBoundingClientRect()
    return box.top >= list.top && box.bottom <= list.bottom
  })
  await expect(menu).toHaveCSS('max-height', '48px'); await expect.poll(reachable).toBe(true)
  await shrink.evaluate(node => (node as HTMLStyleElement).remove()); await expect.poll(reachable).toBe(true)
  expect(await retained.evaluate(value => value.menu.isConnected && value.selected.isConnected)).toBe(true)
  await expect(text).toBeFocused(); expect(await page.evaluate(() => window.localization.snapshot())).toEqual(before)
  await text.press('Enter'); await expect(text).toContainText('choice29'); await text.press('Control+z')
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(before.text)
  await retained.dispose()
})

test('an open completion returns when its editor reenters the viewport without changing size', async ({ page }) => {
  await page.evaluate(() => { document.body.style.overflow = 'hidden'; window.localization = window.roveLocalization.fixture(false, false, true); window.localization.complete() })
  const menu = page.getByRole('listbox', { name: 'Completions', exact: true }), text = page.locator('.cm-content')
  await expect(menu).toBeVisible(); await text.press('ArrowUp')
  const retained = await menu.elementHandle(), before = await page.evaluate(() => window.localization.snapshot())
  await page.evaluate(() => window.localization.relocate(true))
  await expect.poll(() => page.evaluate(() => window.localization.visibility())).toBe(false)
  await expect.poll(() => menu.evaluate(node => node.getBoundingClientRect().bottom < 0)).toBe(true)
  await page.evaluate(() => window.localization.relocate(false))
  await expect.poll(() => page.evaluate(() => window.localization.visibility())).toBe(true)
  await expect.poll(() => menu.evaluate(node => node.getBoundingClientRect().top >= 0)).toBe(true)
  expect(await retained!.evaluate(node => node.isConnected)).toBe(true)
  await expect(menu.getByRole('option', { selected: true })).toHaveText('choice29'); await expect(text).toBeFocused()
  expect(await page.evaluate(() => window.localization.snapshot())).toEqual(before)
  await text.press('Enter'); await expect(text).toContainText('choice29'); await text.press('Control+z')
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(before.text)
  await retained!.dispose()
})

test('incremental phrases preserve search input, fold state, history and original view while updating labels', async ({ page }) => {
  await page.evaluate(() => { window.localization = window.roveLocalization.fixture(true); window.localization.edit(); window.localization.fold(); window.localization.search() })
  const field = page.getByRole('textbox', { name: en.Find, exact: true })
  await field.fill('Tail'); await field.evaluate(node => (node as HTMLInputElement).setSelectionRange(1, 3))
  const retained = await field.evaluateHandle(node => ({ field: node as HTMLInputElement, fold: document.querySelector('.cm-foldPlaceholder')! }))
  for (const locale of ['zh', 'en', 'zh'] as const) {
    const t = locale === 'zh' ? zh : en
    await page.evaluate(locale => window.localization.localize(locale), locale)
    await expect(page.getByRole('textbox', { name: t.Find, exact: true })).toBeFocused()
    expect(await retained.evaluate(value => ({ connected: value.field.isConnected, folded: value.fold.isConnected, caret: value.field.selectionStart, end: value.field.selectionEnd, value: value.field.value })))
      .toEqual({ connected: true, folded: true, caret: 1, end: 3, value: 'Tail' })
    await expect(page.locator('.cm-foldPlaceholder')).toHaveAttribute('aria-label', t['Folded code'])
    await expect(page.locator('.cm-foldPlaceholder')).toHaveAttribute('title', t['Unfold code'])
    await expect(page.locator('.cm-specialChar')).toHaveAttribute('aria-label', t['Control character'] + ' ' + t.bell)
    await expect(page.getByRole('button', { name: t['Next match'], exact: true })).toBeVisible()
    await expect(page.getByRole('checkbox', { name: t['Match case'], exact: true })).toBeVisible()
    await expect(page.locator('.cm-foldGutter [title]').filter({ hasText: '›' }).first()).toHaveAttribute('title', t['Unfold line'])
    expect(await page.evaluate(() => window.localization.snapshot())).toMatchObject({ mounted: 1, destroyed: 0, folds: 1, failures: [] })
  }
  await page.getByRole('button', { name: zh.Close, exact: true }).click()
  await page.evaluate(() => window.localization.undo())
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(await page.evaluate(() => window.localization.original))
  await page.evaluate(() => window.localization.redo())
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(await page.evaluate(() => window.localization.original + 'Edit.'))
})

test('goto-line updates its existing form and retains an entered destination; literal dialog labels stay literal', async ({ page }) => {
  await page.evaluate(() => { window.localization = window.roveLocalization.fixture(true); window.localization.goto() })
  const input = page.getByRole('textbox', { name: en['Go to line'] + ':', exact: true })
  await input.fill('2:4'); await input.evaluate(node => (node as HTMLInputElement).setSelectionRange(1, 2))
  const retained = await input.elementHandle()
  await page.evaluate(() => window.localization.localize('zh'))
  expect(await retained!.evaluate(node => ({ connected: node.isConnected, value: (node as HTMLInputElement).value, caret: (node as HTMLInputElement).selectionStart }))).toEqual({ connected: true, value: '2:4', caret: 1 })
  await expect(page.getByRole('textbox', { name: zh['Go to line'] + ':', exact: true })).toBeFocused()
  await page.getByRole('button', { name: zh.Go, exact: true }).click()
  await expect(page.locator('.cm-goto-line')).toHaveCount(0)
  expect((await page.evaluate(() => window.localization.snapshot())).head).toBe('function alpha() {\n'.length + 4)
  await page.evaluate(() => window.localization.literalDialog()); await page.evaluate(() => window.localization.localize('en'))
  await expect(page.getByRole('textbox', { name: 'Literal label:', exact: true })).toHaveValue('untouched')
  await expect(page.getByRole('button', { name: 'Literal submit', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: en.Close, exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.localization.snapshot())).toMatchObject({ mounted: 1, destroyed: 0, failures: [] })
})

test('open completions keep their original query and selected choice through locale changes', async ({ page }) => {
  await page.evaluate(() => { window.localization = window.roveLocalization.fixture(true); window.localization.complete() })
  const list = page.getByRole('listbox', { name: en.Completions, exact: true }); await expect(list).toBeVisible()
  const retained = await list.elementHandle(), selected = await list.locator('[aria-selected=true]').textContent()
  await page.evaluate(() => window.localization.localize('zh'))
  expect((await page.evaluate(() => window.localization.snapshot())).failures).toEqual([])
  await expect(page.getByRole('listbox', { name: zh.Completions, exact: true })).toBeVisible()
  expect(await retained!.evaluate(node => node.isConnected)).toBe(true)
  expect(await list.locator('[aria-selected=true]').count()).toBe(0)
  expect(await page.getByRole('listbox').locator('[aria-selected=true]').textContent()).toBe(selected)
  expect(await page.evaluate(() => window.localization.snapshot())).toMatchObject({ mounted: 1, destroyed: 0, requests: 1, failures: [] })
  expect(await page.evaluate(() => window.localization.accept())).toBe(true)
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(await page.evaluate(() => window.localization.original) + selected)
  await page.evaluate(() => window.localization.undo())
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(await page.evaluate(() => window.localization.original))
})

test('callers without incremental phrases retain the upstream full-redraw behavior', async ({ page }) => {
  await page.evaluate(() => { window.localization = window.roveLocalization.fixture(false); window.localization.search() })
  const retained = await page.getByRole('textbox', { name: en.Find, exact: true }).elementHandle()
  await page.evaluate(() => window.localization.localize('zh'))
  expect(await retained!.evaluate(node => node.isConnected)).toBe(false)
  await expect(page.getByRole('textbox', { name: zh.Find, exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.localization.snapshot())).toMatchObject({ mounted: 2, destroyed: 1, failures: [] })
})

test('localized completion labels update in place without changing their native insertion or literal overrides', async ({ page }) => {
  await page.evaluate(() => { window.localization = window.roveLocalization.fixture(true, true); window.localization.complete() })
  const menu = page.locator('[role=listbox]'), selected = menu.locator('[aria-selected=true]')
  await expect(selected).toHaveText('Literal choice'); await page.locator('.cm-content').press('ArrowDown')
  await expect(selected).toHaveText(en['Heading 2'])
  const retained = await selected.evaluateHandle(node => ({ node, label: node.querySelector('.cm-completionLabel')!, menu: node.parentElement! }))
  for (const language of ['zh', 'en', 'zh'] as const) {
    await page.evaluate(language => window.localization.localize(language), language)
    await expect(selected).toHaveText((language === 'zh' ? zh : en)['Heading 2'])
    await expect(menu.getByRole('option', { name: 'Literal choice', exact: true })).toHaveCount(1)
    expect(await retained.evaluate(value => value.node.isConnected && value.label.isConnected && value.menu.isConnected)).toBe(true)
    expect(await page.evaluate(() => window.localization.snapshot())).toMatchObject({ mounted: 1, destroyed: 0, requests: 1, failures: [] })
  }
  expect(await page.evaluate(() => window.localization.accept())).toBe(true)
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(await page.evaluate(() => window.localization.original + 'chosen'))
  await page.evaluate(() => window.localization.undo())
  expect((await page.evaluate(() => window.localization.snapshot())).text).toBe(await page.evaluate(() => window.localization.original))
  await retained.dispose()
})
})
