import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { openSourceFile } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('source reading survives restart, external edits and font changes independently of the caret', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-source-reading-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/source-reading-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const markdown = '\ufeff# Reading\r\n\r\n' + Array.from({ length: 800 }, (_, i) => `Passage ${i}: keep this text visible while reading independently of the editing caret.\r\n\r\n`).join('')
  const source = Array.from({ length: 1000 }, (_, i) => `Line ${i}: a separate source reading position.\n`).join('')
  await writeFile(join(root, 'reading.md'), markdown); await writeFile(join(root, 'source.txt'), source)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, language: 'en' | 'zh' = 'en'
  const errors: string[] = [], consoleErrors: string[] = []
  const label = (value: keyof typeof zh) => language === 'zh' ? zh[value] : value
  const editor = () => page.getByRole('region', { name: label('Text editor'), exact: true })
  const text = () => editor().getByRole('textbox', { name: label('Editor text'), exact: true })
  const scroller = () => editor().locator('.cm-scroller')
  const choose = async (name: string) => {
    if (!name.endsWith('.md')) { await openSourceFile(page, name); return }
    const shell = page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
    await shell.getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    await expect(text()).toBeVisible()
  }
  const readingLine = () => scroller().evaluate(node => {
    const top = node.getBoundingClientRect().top
    return [...node.querySelectorAll('.cm-line')].find(line => line.textContent?.trim() && line.getBoundingClientRect().bottom > top + 2)?.textContent ?? ''
  })
  const visible = (line: string) => expect(text().locator('.cm-line').filter({ hasText: line })).toBeInViewport()
  const stored = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).map(key => JSON.parse(localStorage.getItem(key)!)))
  const scroll = async (top: number) => {
    const previous = await scroller().evaluate(node => node.scrollTop)
    await scroller().hover(); await page.mouse.wheel(0, top - previous)
    await expect.poll(() => scroller().evaluate(node => node.scrollTop)).toBeGreaterThan(top - 100)
    await expect.poll(async () => (await stored()).some(draft => draft.readingPosition?.position > 0)).toBe(true)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', entry => { if (entry.type() === 'error') consoleErrors.push(entry.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1100, 900)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (first) await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    first = false
  }
  try {
    await launch(); await choose('reading.md')
    await editor().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const settingsPanel = editor().getByRole('complementary', { name: 'Editor settings', exact: true })
    await settingsPanel.getByLabel('Font size', { exact: true }).fill('15')
    await settingsPanel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(settingsPanel).toContainText('Editor preferences applied.')
    await settingsPanel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await text().focus(); await text().press('Control+Home'); await editor().getByLabel('Markdown view', { exact: true }).focus()
    await scroll(14000); const markdownLine = await readingLine(); expect(markdownLine).toMatch(/^Passage /)
    await expect.poll(async () => (await stored()).some(draft => draft.path === 'reading.md' && draft.anchor < 5 && draft.readingPosition?.position > 10000)).toBe(true)
    await choose('source.txt'); await text().focus(); await text().press('Control+Home')
    await editor().getByRole('button', { name: 'Editor settings', exact: true }).focus()
    await scroll(8000); const sourceLine = await readingLine(); expect(sourceLine).toMatch(/^Line /)
    // Close immediately after another scroll; shutdown must capture before stopping.
    await scroller().evaluate(node => { node.scrollTop += 300 })
    const finalSourceLine = await readingLine()
    await app!.close(); app = undefined; await launch()
    await visible(finalSourceLine); await choose('reading.md'); await visible(markdownLine)
    await page.screenshot({ path: join(artifacts, '01-reading-after-restart.png') })
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await visible(markdownLine)
    const preferences = JSON.parse(await readFile(settings, 'utf8')), namespace = Object.keys(preferences).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(namespace).toBeTruthy(); preferences[namespace].documentFontSize = 22
    await writeFile(settings, JSON.stringify(preferences))
    await expect(text()).toHaveCSS('font-size', '22px'); await visible(markdownLine)
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(750, 900) }))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(750)
    await visible(markdownLine)
    await page.screenshot({ path: join(artifacts, '02-font-and-width.png') })
    await choose('source.txt')
    const changedMarkdown = markdown.replace('# Reading\r\n', '# Reading\r\n' + 'An outside insertion.\r\n\r\n'.repeat(30))
    await writeFile(join(root, 'reading.md'), changedMarkdown)
    await expect.poll(async () => (await stored()).some(draft => draft.others?.some((other: { path: string; text: string }) => other.path === 'reading.md' && other.text === changedMarkdown))).toBe(true)
    await app!.close(); app = undefined; await launch(); await choose('reading.md'); await visible(markdownLine)
    await text().focus(); await text().press('Control+End'); await page.keyboard.insertText('An ordinary edit.')
    await expect.poll(() => readFile(join(root, 'reading.md'), 'utf8')).toBe(changedMarkdown + 'An ordinary edit.')
    await text().press('Control+z'); await expect.poll(() => readFile(join(root, 'reading.md'), 'utf8')).toBe(changedMarkdown)
    await scroll(6000); await scroller().hover()
    const beforeWheel = await scroller().evaluate(node => node.scrollTop)
    await page.mouse.wheel(0, 500)
    await expect.poll(() => scroller().evaluate(node => node.scrollTop)).toBeGreaterThan(beforeWheel + 450)
    const later = await readingLine(); await expect.poll(async () => (await stored()).some(draft => draft.path === 'reading.md' && draft.readingPosition?.position > 0)).toBe(true)
    // Ordinary scrolling must establish a new reading anchor without relying on
    // a settings change to re-arm navigation before the workspace moves its DOM.
    await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click(); await visible(later)
    await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click(); await visible(later)
    const localized = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...localized, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); language = 'zh'
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    await expect(text()).toBeVisible(); await visible(later)
    await page.screenshot({ path: join(artifacts, '03-reading-chinese-light.png') })
    await page.getByRole('button', { name: zh['Maximize pane'], exact: true }).last().click()
    await visible(later)
    await page.screenshot({ path: join(artifacts, '04-reading-chinese-light-maximized.png') })
    expect(await readFile(join(root, 'reading.md'), 'utf8')).toBe(changedMarkdown)
    expect(await readFile(join(root, 'source.txt'), 'utf8')).toBe(source)
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ markdownLine, finalSourceLine, independentCaret: true, moduleRestart: true, appRestart: true, externalChange: true, fontChange: true, narrowChinese: true, exactBytesAndUndo: true, errors, consoleErrors }, null, 2))
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}); await writeFile(join(artifacts, 'failure-drafts.json'), JSON.stringify(await stored(), null, 2)).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
