import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('private Markdown PDF uses the original reader independently of primary pages, language, drafts and acceptance', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-private-pdf-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'media')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md')
  const original = '\ufeff# PDF review\r\n\nOriginal paragraph.\r\n\n![Primary pages](media/pages.pdf#page=1)\r\n\nTail.\n'
  const replacement = '# Private pages\n\n![Review pages](media/pages.pdf#page=2)\n\nTail.\n'
  await writeFile(path, original); await writeFile(join(root, 'media/pages.pdf'), pdfFixture())
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, language: 'en' | 'zh' = 'en', first = true
  const errors: string[] = [], stages: unknown[] = []
  const t = (key: keyof typeof en) => language === 'zh' ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const privateView = () => page.locator('[data-markdown-suggestion-editor]')
  const text = () => privateView().locator('.cm-content')
  const pdf = () => privateView().locator('[data-inline-pdf]')
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1500, 1200)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) {
      const enable = page.getByRole('button', { name: t('Enable'), exact: true })
      if (await enable.isVisible()) await enable.click()
    }
    const open = page.getByRole('button', { name: t('Open view'), exact: true })
    await expect(open).toBeEnabled(); await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      if (!await shell().isVisible()) { const rich = page.getByRole('region', { name: t('Document editor'), exact: true }); await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click() }
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  try {
    await launch()
    const primary = () => page.locator('[data-source-pane]').first().locator('.cm-content').first()
    await primary().press('Control+End'); await expect(page.locator('[data-inline-pdf] [data-ready=true] canvas')).toHaveCount(1)
    await primary().press('Control+Home'); await primary().press('Control+f')
    const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
    await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
    await privateView().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source'); await text().fill(replacement)
    await privateView().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('live'); await text().press('Control+End')
    await expect(pdf().locator('[data-ready=true] canvas')).toHaveCount(1)
    const pageField = pdf().locator('input[type=number]'); await expect(pageField).toHaveValue('2')
    await expect(pdf().getByRole('button', { name: t('Next PDF page'), exact: true })).toBeDisabled()
    const primaryPdf = primary().locator('[data-inline-pdf]')
    await expect(primaryPdf.locator('input[type=number]')).toHaveValue('1')
    await pageField.fill('1')
    const held = await pdf().evaluateHandle(node => ({ node, input: node.querySelector('input')!, canvas: node.querySelector('canvas')! }))
    for (const [locale, theme] of [['zh', 'dark'], ['en', 'light'], ['zh', 'light']] as const) {
      const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: locale }, 'ui-theme': { preference: theme } }))
      await expect(page.locator('html')).toHaveAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en'); await expect(page.locator('html')).toHaveCSS('color-scheme', theme); language = locale
      const state = await held.evaluate(value => ({ connected: value.node.isConnected && value.input.isConnected && value.canvas.isConnected, focused: document.activeElement === value.input, value: value.input.value, rendered: value.canvas.getAttribute('aria-label') }))
      stages.push({ locale, theme, ...state }); expect(state).toEqual({ connected: true, focused: true, value: '1', rendered: 'Review pages · 2' })
      await expect(pageField).toHaveAttribute('aria-label', t('PDF page')); await expect(pdf().getByRole('button', { name: t('Previous PDF page'), exact: true })).toBeEnabled()
      expect(await readFile(path, 'utf8')).toBe(original)
    }
    await pageField.press('Enter'); await expect(pdf().locator('[data-ready=true] canvas')).toHaveAttribute('aria-label', 'Review pages · 1')
    await expect.poll(() => held.evaluate(value => !value.canvas.isConnected && !value.canvas.width && !value.canvas.height)).toBe(true)
    await pdf().getByRole('button', { name: t('Next PDF page'), exact: true }).click(); await expect(pageField).toHaveValue('2')
    await expect(pdf().locator('[data-ready=true] canvas')).toHaveAttribute('aria-label', 'Review pages · 2')
    await expect(primaryPdf.locator('input[type=number]')).toHaveValue('1')
    await page.screenshot({ path: join(evidence, '01-independent-private-pages.png') })
    const currentCanvas = await pdf().locator('canvas').elementHandle()
    await privateView().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source')
    await expect(pdf()).toHaveCount(0); await expect.poll(() => currentCanvas!.evaluate(node => !node.isConnected && !(node as HTMLCanvasElement).width)).toBe(true)
    await text().press('Control+a'); await text().press('Control+c'); expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(replacement)
    await text().press('Control+End'); await page.keyboard.insertText('Continued.'); await text().press('Control+z')
    await text().press('Control+a'); await text().press('Control+c'); expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(replacement)
    expect(await readFile(path, 'utf8')).toBe(original); await held.dispose(); await currentCanvas!.dispose()
    await app!.close(); app = undefined
    const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'en' } })); language = 'en'
    await launch()
    if (!await comments().isVisible()) { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
    await text().press('Control+End'); await expect(pdf().locator('[data-ready=true] canvas')).toHaveCount(1); await expect(pdf().locator('input')).toHaveValue('2')
    expect(await readFile(path, 'utf8')).toBe(original)
    await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
    await expect(privateView()).toHaveCount(0); await expect.poll(async () => Object.keys(readMarkdownComments(await readFile(path, 'utf8')).threads).length).toBe(1)
    const posted = await readFile(path, 'utf8'), metadata = readMarkdownComments(posted), thread = Object.values(metadata.threads)[0]!
    expect(thread.comments[thread.initialCommentId!]!.suggestion!.replacement).toBe(replacement)
    await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
    await expect.poll(async () => readMarkdownComments(await readFile(path, 'utf8')).threads[thread.id]?.comments[thread.initialCommentId!]?.suggestion?.decision?.accepted).toBe(true)
    const accepted = await readFile(path, 'utf8'), acceptedData = readMarkdownComments(accepted)
    expect(accepted.slice(0, acceptedData.region!.from)).toBe(posted.slice(0, metadata.region!.from).replace('Original paragraph.', replacement.replaceAll('\n', '\r\n')))
    await comments().getByRole('button', { name: t('Close document panel'), exact: true }).click()
    const acceptedReaders = async () => {
      // Original readers release canvases outside the viewport. Visit each
      // accepted reference rather than requiring offscreen pages to stay alive.
      await primary().press('Control+Home')
      await expect(primary().locator('[data-inline-pdf] [data-ready=true] canvas[aria-label="Review pages · 2"]')).toHaveCount(1)
      await primary().press('Control+End')
      await expect(primary().locator('[data-inline-pdf] [data-ready=true] canvas[aria-label="Primary pages · 1"]')).toHaveCount(1)
    }
    await acceptedReaders()
    await primary().press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(posted)
    await primary().press('Control+Shift+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(accepted); await primary().press('Control+End')
    await acceptedReaders()
    await page.screenshot({ path: join(evidence, '02-accepted-original-reader.png') }); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, stages, errors, original, replacement, posted, accepted }, null, 2))
  } finally {
    if (page) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, stages }, null, 2))
  }
})
