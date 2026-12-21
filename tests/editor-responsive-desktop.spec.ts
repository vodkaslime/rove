import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('narrow editor panes retain complete titles, usable navigation, settings and editable Markdown tables', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-responsive-')), profile = join(root, 'profile')
  const artifacts = await mkdtemp(resolve('.artifacts/editor-responsive-'))
  console.log('Responsive editor evidence: ' + artifacts)
  await mkdir(profile); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/writing.rove.json'), markdownPath = join(root, 'Notes/writing.md')
  const title = 'A clear writing surface across narrow panes'
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-13T00:00:00.000Z', updatedAt: '2026-12-13T00:00:00.000Z', tags: [], properties: {},
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Keep the writing comfortable beside a terminal.', styles: {} }] }] }
  const markdown = '# Structured\n\nReadable text beside a terminal.\n\n| Header | Other |\n| --- | --- |\n| Value | Keep |\n\n| First | Second | Third | Fourth |\n| --- | --- | --- | --- |\n| One | Two | Three | Four |\n'
  await writeFile(path, JSON.stringify(note)); await writeFile(markdownPath, markdown)
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = [], geometry: unknown[] = []
  const native = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const resize = (width: number) => app!.browserWindow(page).then(window => window.evaluate((win, width) => { win.setMinimumSize(360, 480); win.setSize(width, 780) }, width))
  const capture = (name: string) => page.screenshot({ path: join(artifacts, name + '.png') })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  const toolbarFits = async (editor: Locator) => {
    const header = editor.locator('[data-editor-toolbar]'), tabs = header.getByRole('tablist')
    await expect(tabs).toBeVisible()
    const measured = await header.evaluate(element => ({ width: element.clientWidth, scrollWidth: element.scrollWidth,
      tabs: element.querySelector('[role=tablist]')!.getBoundingClientRect().width }))
    geometry.push({ toolbar: measured }); expect(measured.scrollWidth).toBeLessThanOrEqual(measured.width + 1)
    expect(measured.tabs).toBeGreaterThan(90)
  }
  const sourceAction = async (name: string) => {
    const action = source().getByRole('button', { name, exact: true })
    if (!(await action.isVisible())) await source().getByLabel('Editor actions', { exact: true }).click()
    await action.click()
  }
  try {
    await launch(); await resize(520)
    const heading = native().getByRole('textbox', { name: 'Document title', exact: true })
    await expect(heading).toHaveValue(title); await capture('01-narrow-native')
    await expect.poll(() => heading.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await expect.poll(() => heading.evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
    expect((await heading.boundingBox())!.height).toBeGreaterThan(60)
    await toolbarFits(native())
    await heading.fill(title + '\nwithout clipping')
    await expect(heading).toHaveValue(title + ' without clipping')
    await heading.press('Enter'); await expect(native().locator('.bn-editor')).toBeFocused()
    await expect.poll(async () => (await read()).title).toBe(title + ' without clipping')
    await native().getByLabel('Document actions', { exact: true }).click()
    await native().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await expect(picker.getByRole('combobox')).toBeFocused(); await page.keyboard.press('Escape')
    await native().getByLabel('Document actions', { exact: true }).click()
    await native().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const preferences = native().getByRole('complementary', { name: 'Editor settings', exact: true })
    await expect(preferences.getByLabel('Font size', { exact: true })).toHaveValue('16')
    await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await native().getByLabel('Document actions', { exact: true }).click()
    await native().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await sourceAction('Browse files')
    const browser = source().getByRole('complementary', { name: 'Browse files', exact: true })
    await browser.getByLabel('File path', { exact: true }).fill('Notes/writing.md')
    await browser.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(source().getByRole('button', { name: 'Row 2, column 1', exact: true }).first()).toBeVisible()
    await toolbarFits(source())
    const headingLine = source().locator('.rove-md-heading-1')
    expect((await headingLine.boundingBox())!.height).toBeLessThan(60)
    const small = source().locator('[data-markdown-table]').first(), large = source().locator('[data-markdown-table]').last()
    await expect.poll(() => small.locator('.rove-markdown-table-scroll').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
    await expect.poll(() => large.locator('.rove-markdown-table-scroll').evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(50)
    expect((await small.locator('.rove-markdown-table-tools').boundingBox())!.height).toBeLessThan(40)
    await capture('02-narrow-markdown')
    await small.getByText('Table actions', { exact: true }).click()
    await expect(small.getByRole('combobox', { name: 'Column alignment', exact: true })).toBeVisible()
    await expect(small.getByRole('button', { name: 'Edit table source', exact: true })).toBeVisible()
    const menuBounds = (await small.locator('.rove-markdown-table-menu').boundingBox())!, editorBounds = (await source().boundingBox())!
    expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(editorBounds.x + editorBounds.width)
    await small.getByRole('combobox', { name: 'Column alignment', exact: true }).selectOption('center')
    await expect.poll(() => readFile(markdownPath, 'utf8')).not.toBe(markdown)
    await small.getByRole('button', { name: 'Edit table source', exact: true }).click()
    await expect(source().getByRole('textbox', { name: 'Editor text', exact: true })).toBeFocused()
    await expect(source().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('| Header | Other |')
    await page.keyboard.press('Control+z'); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown)
    await small.getByRole('button', { name: 'Row 2, column 1', exact: true }).click()
    const field = small.getByRole('textbox', { name: 'Row 2, column 1', exact: true })
    await field.fill('Edited'); await field.press('Tab')
    await expect(small.getByRole('textbox', { name: 'Row 2, column 2', exact: true })).toBeFocused()
    await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown.replace('| Value |', '| Edited |'))
    await page.keyboard.press('Control+z'); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown)
    await large.getByRole('button', { name: 'Row 2, column 4', exact: true }).click()
    await expect(large.getByRole('textbox', { name: 'Row 2, column 4', exact: true })).toBeFocused()
    expect(await large.locator('.rove-markdown-table-scroll').evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
    await sourceAction('Editor settings')
    await expect(source().getByRole('complementary', { name: 'Editor settings', exact: true })).toBeVisible()
    await source().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await sourceAction('Find and replace'); await expect(source().locator('.cm-search input[name=search]')).toBeVisible()
    await page.keyboard.press('Escape')
    await resize(1440); await expect(source().locator('[data-editor-toolbar]').getByRole('button', { name: 'Browse files', exact: true })).toBeVisible()
    await capture('03-wide-markdown'); expect(await readFile(markdownPath, 'utf8')).toBe(markdown)
    await app!.close(); app = undefined; await launch(); await resize(520)
    await expect(source().getByRole('button', { name: 'Row 2, column 1', exact: true }).first()).toHaveText('Value')
    await source().getByRole('tab', { name: title + ' without clipping', exact: true }).click()
    await expect(native().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(title + ' without clipping')
    await writeFile(settings, JSON.stringify({ locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const localized = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(localized).toBeVisible(); await toolbarFits(localized); await capture('04-chinese-native')
    await localized.getByLabel(zh['Document actions'], { exact: true }).click()
    await localized.getByRole('button', { name: zh['Open source editor'], exact: true }).click()
    await expect(page.getByRole('combobox', { name: zh['Markdown view'], exact: true })).toBeVisible()
    await capture('05-chinese-markdown')
    expect(await readFile(markdownPath, 'utf8')).toBe(markdown)
    expect((await read()).blocks).toEqual(note.blocks); expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } finally {
    if (page && !page.isClosed()) await capture('last-state').catch(() => {})
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ errors, geometry, note: await read(), markdown: await readFile(markdownPath, 'utf8') }, null, 2))
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
