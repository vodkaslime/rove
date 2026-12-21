import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown column widths persist through real resizing, original undo, restart and exported reading copies', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-table-widths-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'widths.md')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Table widths\r\n\n| Name | Value |\r\n| :--- | ---: |\n| **First** | Second |\r\n| More words | Kept |\n\nAfter.\r\n'
  await writeFile(path, original)
  const widths = (left: number, right: number) => original.replace(':--- | ---:', ':' + '-'.repeat(left) + ' | ' + '-'.repeat(right) + ':')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], pids: number[] = [], t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true }), table = () => shell().locator('[data-markdown-table]').first()
  const resize = () => table().getByRole('separator', { name: t('Resize column {column}').replace('{column}', '1'), exact: true })
  const ratio = () => table().locator('thead th').evaluateAll(cells => cells[0]!.getBoundingClientRect().width / cells.reduce((sum, cell) => sum + cell.getBoundingClientRect().width, 0))
  const disk = () => readFile(path, 'utf8')
  const menu = async () => { await table().getByText(t('Table actions'), { exact: true }).click() }
  const undo = async (expected: string) => { await resize().press('Control+z'); await expect.poll(disk).toBe(expected) }
  const percentage = async (value: number) => {
    await resize().focus(); await menu(); const input = table().getByLabel(t('Column width (%)'), { exact: true })
    await input.fill(String(value)); await input.press('Tab'); await menu()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env }); pids.push(app.process().pid!)
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    await selectModule(page, en['Text editor']); const enable = page.getByRole('button', { name: en['Enable'], exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    if (first) await page.getByRole('button', { name: en['Maximize pane'], exact: true }).last().click()
    if (!await shell().isVisible()) { const rich = page.getByRole('region', { name: en['Document editor'], exact: true }); await rich.getByLabel(en['Document actions'], { exact: true }).click(); await rich.getByRole('button', { name: en['Open source editor'], exact: true }).click() }
    first = false
  }
  const gesture = async (distance: number) => {
    const box = (await resize().boundingBox())!; await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + distance, box.y + box.height / 2, { steps: 8 })
  }
  try {
    await launch(); await openSourceFile(page, 'widths.md'); await shell().getByLabel(t('Markdown view'), { exact: true }).focus()
    await expect.poll(ratio).toBeCloseTo(.5, 2); expect(await disk()).toBe(original)
    await resize().press('ArrowRight'); await expect.poll(disk).toBe(widths(52, 48)); await expect.poll(ratio).toBeCloseTo(.52, 2)
    await undo(original); await resize().press('Control+Shift+z'); await expect.poll(disk).toBe(widths(52, 48)); await undo(original)
    await gesture(90); expect(await disk()).toBe(original); await page.keyboard.press('Escape'); await page.mouse.up()
    await expect.poll(ratio).toBeCloseTo(.5, 2); expect(await disk()).toBe(original)
    const totalWidth = (await table().locator('table').boundingBox())!.width
    await gesture(totalWidth * .2); expect(await disk()).toBe(original); await page.mouse.up()
    await expect.poll(ratio).toBeCloseTo(.7, 2); await expect.poll(disk).toBe(widths(70, 30))
    await page.screenshot({ path: join(evidence, '01-resized-table-dark.png') }); await undo(original)
    await percentage(70); await expect.poll(disk).toBe(widths(70, 30)); await expect.poll(ratio).toBeCloseTo(.7, 2)
    await menu(); await table().getByRole('button', { name: t('Move column right'), exact: true }).click()
    await expect.poll(ratio).toBeCloseTo(.3, 2); await expect(table().locator('thead th').last()).toContainText('Name')
    await undo(widths(70, 30)); await menu(); await table().getByRole('button', { name: t('Equal column widths'), exact: true }).click()
    await expect.poll(disk).toBe(original); await undo(widths(70, 30))

    await shell().getByRole('button', { name: t('Editor settings'), exact: true }).click()
    const preferences = shell().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).uncheck(); await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(preferences).toContainText(t('Editor preferences applied.')); await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    await resize().press('ArrowRight'); await expect.poll(ratio).toBeCloseTo(.72, 2); await page.waitForTimeout(2200); expect(await disk()).toBe(widths(70, 30))
    await shell().getByRole('textbox', { name: t('Editor text'), exact: true }).press('Control+s'); await expect.poll(disk).toBe(widths(72, 28))
    await shell().getByRole('button', { name: t('Editor settings'), exact: true }).click(); await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).check()
    await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click(); await expect(preferences).toContainText(t('Editor preferences applied.')); await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    await percentage(70); await expect.poll(disk).toBe(widths(70, 30))
    await app!.close(); app = undefined; await launch(); await shell().getByLabel(t('Markdown view'), { exact: true }).focus()
    await expect.poll(ratio).toBeCloseTo(.7, 2)
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('reading'); await expect(resize()).toBeHidden(); await expect.poll(ratio).toBeCloseTo(.7, 2)
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('live')
    await gesture(-80); await writeFile(path, widths(40, 60)); await expect.poll(ratio).toBeCloseTo(.4, 2); await page.mouse.up(); expect(await disk()).toBe(widths(40, 60))
    await percentage(70); await expect.poll(disk).toBe(widths(70, 30))

    await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Export document'), exact: true }).click()
    const dialog = page.getByRole('dialog', { name: t('Export document'), exact: true }); await expect(dialog.getByLabel(t('Export format'), { exact: true })).toBeEnabled()
    await dialog.getByLabel(t('Export format'), { exact: true }).selectOption('html'); await expect(dialog.getByRole('button', { name: t('Download package'), exact: true })).toBeEnabled()
    const destination = join(root, 'reading.zip'); await (await app!.browserWindow(page)).evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, destination)
    await dialog.getByRole('button', { name: t('Download package'), exact: true }).click(); await expect.poll(() => readFile(destination).then(bytes => bytes.length).catch(() => 0)).toBeGreaterThan(100)
    const files = readDocumentArchive(new Uint8Array(await readFile(destination))); expect(Buffer.from(files['files/widths.md']!).toString()).toBe(widths(70, 30))
    const html = join(root, 'reading.html'); await writeFile(html, files['document.html']!)
    const opened = app!.waitForEvent('window'); await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 1100, height: 700, show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, html)
    const consumer = await opened; expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await expect(consumer.locator('table')).toContainText('Second')
    expect(await consumer.locator('tr').evaluateAll(rows => rows.map(row => [...row.querySelectorAll('th,td')].map(cell => getComputedStyle(cell).textAlign)))).toEqual([['left', 'right'], ['left', 'right'], ['left', 'right']])
    const exportRatio = await consumer.locator('tr').first().locator('th,td').evaluateAll(cells => cells[0]!.getBoundingClientRect().width / cells.reduce((sum, cell) => sum + cell.getBoundingClientRect().width, 0))
    expect(Math.abs(exportRatio - .7)).toBeLessThan(.03)
    await consumer.screenshot({ path: join(evidence, '02-independent-html.png') }); await consumer.close()
    await dialog.getByRole('button', { name: t('Close document panel'), exact: true }).click()
    const stored = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...stored, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await (await app!.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 850) })
    await expect(page.getByRole('button', { name: zh['Modules'], exact: true })).toBeVisible(); await resize().focus(); await menu()
    const chineseWidth = table().getByLabel(zh['Column width (%)'], { exact: true })
    await expect(chineseWidth).toHaveValue('70'); await chineseWidth.focus(); await expect(chineseWidth).toBeFocused()
    await chineseWidth.fill('65'); await chineseWidth.press('Tab'); await expect.poll(disk).toBe(widths(65, 35))
    await chineseWidth.fill('70'); await chineseWidth.press('Tab'); await expect.poll(disk).toBe(widths(70, 30))
    await chineseWidth.focus()
    await expect.poll(() => shell().locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-chinese-light-width-controls.png') })
    expect(errors).toEqual([]); expect(await disk()).toBe(widths(70, 30))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, pids, errors, exportRatio, exactSource: await disk(), pointerResize: true, cancellation: true, externalChange: true }, null, 2))
  } finally {
    if (app) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close(); await writeFile(join(evidence, 'cleanup.json'), JSON.stringify({ errors, processes: pids.map(pid => { try { process.kill(pid, 0); return { pid, running: true } } catch { return { pid, running: false } } }) }, null, 2))
  }
})
