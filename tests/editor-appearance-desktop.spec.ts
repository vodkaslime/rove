import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('editor appearance previews and persists fonts/colors across native, live Markdown, source, external changes and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-editor-appearance-')), profile = join(root, 'profile'), artifacts = await mkdtemp(resolve('.artifacts/editor-appearance-desktop-'))
  await mkdir(profile); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/appearance.rove.json'), sourcePath = join(root, 'appearance.md')
  const original = JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Appearance sample', createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {}, blocks: [
    { id: 'prose', type: 'paragraph', content: [{ type: 'text', text: 'Keep this writing unchanged.', styles: {} }] },
  ] } satisfies NoteDocument)
  const markdown = '\uFEFF# Same typography\r\n\r\n' + 'Keep this Markdown unchanged. '.repeat(24) + '\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original); await writeFile(sourcePath, markdown)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, language: 'en' | 'zh' = 'en', stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const label = (key: keyof typeof zh) => language === 'zh' ? zh[key] : key
  const native = () => page.getByRole('region', { name: label('Document editor'), exact: true })
  const source = () => page.getByRole('region', { name: label('Text editor'), exact: true })
  const shell = () => page.getByRole('region', { name: new RegExp(`^(${label('Document editor')}|${label('Text editor')})$`) })
  const prefs = () => shell().getByRole('complementary', { name: label('Editor settings'), exact: true })
  const sample = () => prefs().getByRole('region', { name: label('Appearance preview'), exact: true })
  let pageWidth = 520
  const writingLayout = async () => {
    const content = source().locator('.cm-content')
    await expect(content).toHaveCSS('max-width', `${pageWidth}px`)
    await expect(content).toHaveClass(/cm-lineWrapping/)
    await expect(source().locator('.cm-gutters')).toHaveCount(0)
    await expect(source().locator('.cm-activeLine')).toHaveCount(0)
    await expect(source().getByRole('button', { name: /^Ln \d+, Col \d+$/ })).toHaveCount(0)
    await expect.poll(() => content.evaluate((node, width) => {
      const scroller = node.closest('.cm-scroller')!, box = node.getBoundingClientRect(), outer = scroller.getBoundingClientRect()
      const available = scroller.clientWidth
      return Math.abs(box.width - Math.min(width, available)) < 2
        && Math.abs(box.left - outer.left - (available - box.width) / 2) < 2
        && scroller.scrollWidth <= available + 2
    }, pageWidth)).toBe(true)
  }
  const openSettings = async () => {
    const owner = await source().isVisible() ? source() : native(), actions = await source().isVisible() ? 'Editor actions' : 'Document actions'
    const button = owner.getByRole('button', { name: label('Editor settings'), exact: true })
    if (!(await button.isVisible())) await owner.getByLabel(label(actions), { exact: true }).click()
    await button.click()
    await expect(prefs()).toBeVisible()
    await expect(prefs().getByLabel(label('Font family'), { exact: true })).toBeFocused()
    const drawer = (await prefs().boundingBox())!, ownerBounds = (await owner.boundingBox())!
    expect(Math.abs(drawer.x + drawer.width - ownerBounds.x - ownerBounds.width)).toBeLessThan(2)
    expect(drawer.y - ownerBounds.y).toBeLessThan(80)
    expect(drawer.height).toBeGreaterThan(ownerBounds.height * .7)
  }
  const closeSettings = async () => {
    await prefs().getByRole('button', { name: label('Close editor panel'), exact: true }).click()
    await expect(prefs()).toHaveCount(0)
    const button = shell().getByRole('button', { name: label('Editor settings'), exact: true })
    if (await button.isVisible()) await expect(button).toBeFocused()
    else await expect(shell().getByLabel(label(await source().isVisible() ? 'Editor actions' : 'Document actions'), { exact: true })).toBeFocused()
  }
  const apply = async () => { await prefs().getByRole('button', { name: label('Apply editor preferences'), exact: true }).click(); await expect(prefs()).toContainText(label('Editor preferences applied.')) }
  const switchTo = async (name: string) => {
    const button = shell().getByRole('button', { name: label('Switch document'), exact: true })
    if (!(await button.isVisible())) await shell().getByLabel(label(await source().isVisible() ? 'Editor actions' : 'Document actions'), { exact: true }).click()
    await button.click()
    const picker = page.getByRole('dialog', { name: label('Switch document'), exact: true }); await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter')
  }
  const stored = async () => { const data = JSON.parse(await readFile(settings, 'utf8')), ns = Object.keys(data).find(key => key.startsWith('rove-builtin-editor-'))!; return { data, ns, value: data[ns] as Record<string, unknown> } }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  const serif = 'Georgia, "Times New Roman", serif', mono = '"DejaVu Sans Mono", monospace', external = '"DejaVu Serif", serif'
  const draftAppearance = async () => {
    await prefs().getByLabel('Font family', { exact: true }).selectOption(serif)
    await prefs().getByLabel('Font size', { exact: true }).fill('19'); await prefs().getByLabel('Line height', { exact: true }).fill('1.8')
    await prefs().getByLabel('Page width', { exact: true }).fill(String(pageWidth))
    // Chromium color inputs use their real input/change handlers; this does not
    // claim operation of the separate OS color-picker dialog.
    await prefs().getByLabel('Choose Editor background', { exact: true }).fill('#faf8f2')
    await prefs().getByLabel('Choose Editor text color', { exact: true }).fill('#20251f')
    await expect(sample()).toHaveCSS('font-size', '19px'); await expect(sample()).toHaveCSS('font-family', /Georgia/)
    await expect(sample()).toHaveCSS('line-height', '34.2px'); await expect(sample()).toHaveCSS('color', 'rgb(32, 37, 31)')
    await expect(sample()).toHaveCSS('background-color', 'rgb(250, 248, 242)')
  }
  try {
    await launch(); await expect(native().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Appearance sample')
    await openSettings(); await expect(prefs().getByLabel('Font family', { exact: true })).toHaveValue('system-ui, sans-serif')
    await draftAppearance(); await expect(native().locator('.bn-editor')).toHaveCSS('font-size', '16px')
    await prefs().getByLabel('Font size', { exact: true }).press('Escape'); await expect(prefs()).toHaveCount(0)
    await expect(native().getByLabel('Document actions', { exact: true })).toBeFocused(); await openSettings(); await draftAppearance()
    expect(await readFile(path, 'utf8')).toBe(original); await closeSettings(); await openSettings()
    await expect(prefs().getByLabel('Font family', { exact: true })).toHaveValue('system-ui, sans-serif'); await expect(prefs().getByLabel('Editor background', { exact: true })).toHaveValue('')
    await draftAppearance(); await sample().evaluate(node => node.scrollIntoView({ block: 'center' }))
    const previewBox = (await sample().boundingBox())!, headerBox = (await prefs().locator(':scope > header').boundingBox())!
    expect(previewBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height)
    await page.screenshot({ path: join(artifacts, '01-native-preview-dark.png') })
    await apply(); await expect(native().locator('.bn-editor')).toHaveCSS('font-size', '19px'); await expect(native().locator('.bn-editor')).toHaveCSS('font-family', /Georgia/)
    expect((await stored()).value).toMatchObject({ documentFontFamily: serif, documentFontSize: 19, documentLineHeight: 1.8, background: '#faf8f2', foreground: '#20251f' })
    await closeSettings(); await switchTo('appearance.md'); await expect(source().getByLabel('Markdown view', { exact: true })).toHaveValue('live')
    await expect(source().locator('.cm-content')).toHaveCSS('font-family', /Georgia/); await expect(source().locator('.cm-content')).toHaveCSS('font-size', '19px')
    await writingLayout()
    await source().locator('.cm-line').filter({ hasText: 'Keep this Markdown unchanged.' }).click()
    await page.keyboard.press('Control+End'); await page.keyboard.insertText('Live writing')
    await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(markdown + 'Live writing')
    await page.keyboard.press('Control+z'); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(markdown)
    await expect(source().locator('.cm-content')).toHaveCSS('outline-style', 'none')
    await page.screenshot({ path: join(artifacts, '05-live-writing-width.png') })
    await openSettings(); await expect(prefs()).toContainText('Typography applies to documents and live Markdown.')
    await expect(prefs().getByLabel('Font size', { exact: true })).toHaveValue('19')
    await expect(prefs().getByLabel('Automatically save workspace files', { exact: true })).toBeChecked()
    await expect(prefs().getByLabel('Line numbers', { exact: true })).toHaveCount(0)
    await expect(prefs().getByLabel('Wrap lines', { exact: true })).toHaveCount(0)
    await prefs().getByLabel('Font size', { exact: true }).fill('20'); await apply(); await expect(source().locator('.cm-content')).toHaveCSS('font-size', '20px')
    await closeSettings(); await source().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const text = () => source().getByRole('textbox', { name: label('Editor text'), exact: true })
    await text().click(); await page.keyboard.press('Control+End'); await page.keyboard.type('Temporary writing')
    await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(markdown + 'Temporary writing')
    await openSettings(); await expect(prefs()).toContainText('Typography applies to source text and code.')
    await expect(prefs().getByLabel('Font size', { exact: true })).toHaveValue('14')
    await prefs().getByLabel('Font family', { exact: true }).selectOption('custom'); await prefs().getByLabel('Custom font family', { exact: true }).fill(mono)
    await prefs().getByLabel('Font size', { exact: true }).fill('16'); await apply()
    await prefs().getByLabel('Wrap lines', { exact: true }).uncheck()
    await prefs().getByLabel('Line numbers', { exact: true }).check()
    await prefs().getByLabel('Highlight current line', { exact: true }).check()
    await prefs().getByLabel('Code folding', { exact: true }).check(); await apply()
    await expect(source().locator('.cm-editor')).toHaveCSS('font-size', '16px'); await expect(source().locator('.cm-scroller')).toHaveCSS('font-family', /DejaVu Sans Mono/)
    expect((await stored()).value).toMatchObject({ fontFamily: mono, fontSize: 16, documentFontSize: 20 })
    await closeSettings(); await text().focus()
    // CodeMirror draws its own caret and intentionally hides the native caret.
    await expect(source().locator('.cm-cursor').first()).toHaveCSS('border-left-color', 'rgb(32, 37, 31)')
    await page.keyboard.press('Control+z'); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(markdown)
    await expect(source().locator('.cm-lineNumbers')).toBeVisible()
    await expect(source().locator('.cm-content')).not.toHaveClass(/cm-lineWrapping/)
    await source().getByLabel('Markdown view', { exact: true }).selectOption('live'); await writingLayout()
    await source().getByLabel('Markdown view', { exact: true }).selectOption('reading'); await writingLayout()
    await source().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await expect(source().locator('.cm-lineNumbers')).toBeVisible()
    expect((await stored()).value).toMatchObject({ lineWrapping: false, lineNumbers: true, highlightLine: true, foldGutter: true, documentWidth: pageWidth })
    console.log('Preview/cancel, native and live Markdown typography, source settings, exact files and ordinary undo passed')
    await openSettings(); await prefs().getByLabel('Font size', { exact: true }).fill('17')
    pageWidth = 640
    const outside = await stored(); outside.data[outside.ns] = { ...outside.value, fontFamily: external, fontSize: 18, documentWidth: pageWidth }; await writeFile(settings, JSON.stringify(outside.data))
    await expect(source().locator('.cm-editor')).toHaveCSS('font-size', '18px'); await expect(prefs().getByLabel('Font size', { exact: true })).toHaveValue('17')
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await expect(prefs().getByRole('alert')).toContainText('Reload before trying again.')
    await prefs().getByRole('button', { name: 'Reload', exact: true }).click()
    await expect(prefs().getByLabel('Font family', { exact: true })).toHaveValue('custom'); await expect(prefs().getByLabel('Custom font family', { exact: true })).toHaveValue(external)
    await expect(sample()).toHaveCSS('font-family', /DejaVu Serif/); await expect(prefs().getByLabel('Font size', { exact: true })).toHaveValue('18')
    await prefs().getByRole('button', { name: 'Use app theme for Editor background', exact: true }).click(); await prefs().getByRole('button', { name: 'Use app theme for Editor text color', exact: true }).click()
    await expect(prefs().getByLabel('Editor background', { exact: true })).toHaveValue(''); await expect(prefs().getByLabel('Editor text color', { exact: true })).toHaveValue('')
    expect((await stored()).value.background).toBe('#faf8f2')
    await apply(); expect((await stored()).value).toMatchObject({ background: '', foreground: '' }); await sample().scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(artifacts, '02-source-settings-dark.png') })
    const themed = await stored(); await writeFile(settings, JSON.stringify({ ...themed.data, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); language = 'zh'
    const nativeWindow = await app!.browserWindow(page); await nativeWindow.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }); await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    await expect(prefs()).toBeVisible(); await sample().scrollIntoViewIfNeeded(); await expect(sample()).toHaveCSS('background-color', 'rgb(250, 250, 248)')
    await expect(sample()).toHaveCSS('color', 'rgb(36, 38, 32)')
    expect(await prefs().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-source-chinese-narrow.png') })
    await closeSettings(); await text().focus(); await expect(source().locator('.cm-cursor').first()).toHaveCSS('border-left-color', 'rgb(36, 38, 32)')
    await switchTo('Appearance sample'); await openSettings()
    await sample().evaluate(node => node.scrollIntoView({ block: 'center' }))
    expect(await prefs().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '04-native-chinese-narrow.png') }); await closeSettings(); await switchTo('appearance.md')
    const english = await stored(); await writeFile(settings, JSON.stringify({ ...english.data, locale: { preference: 'en' } })); language = 'en'
    await expect(source()).toBeVisible(); await nativeWindow.evaluate(win => win.setSize(1440, 1000))
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(source().locator('.cm-editor')).toHaveCSS('font-size', '18px'); await expect(source().locator('.cm-scroller')).toHaveCSS('font-family', /DejaVu Serif/)
    await app!.close(); app = undefined; await launch()
    await expect(source().locator('.cm-editor')).toHaveCSS('font-size', '18px'); await expect(source().locator('.cm-editor')).toHaveCSS('background-color', 'rgb(250, 250, 248)')
    await source().getByLabel('Markdown view', { exact: true }).selectOption('live'); await expect(source().locator('.cm-content')).toHaveCSS('font-size', '20px')
    await writingLayout()
    const restartedWindow = await app!.browserWindow(page)
    await restartedWindow.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) })
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520); await writingLayout()
    await page.screenshot({ path: join(artifacts, '06-live-writing-narrow.png') })
    await switchTo('Appearance sample'); await expect(native().locator('.bn-editor')).toHaveCSS('font-size', '20px'); await expect(native().locator('.bn-editor')).toHaveCSS('font-family', /Georgia/)
    expect(await readFile(path, 'utf8')).toBe(original); expect(await readFile(sourcePath, 'utf8')).toBe(markdown)
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ root, settings: (await stored()).value, native: await readFile(path, 'utf8'), markdown: await readFile(sourcePath, 'utf8'), errors, consoleErrors }, null, 2))
    console.log('External revision guards/reload, theme reset, Chinese/narrow appearance and module/app restart passed; evidence: ' + artifacts)
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.txt'), (await page.locator('body').innerText().catch(() => '')) + '\n' + stderr + '\n' + JSON.stringify({ errors, consoleErrors })) }
    console.error('Retained failure: ' + artifacts); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
