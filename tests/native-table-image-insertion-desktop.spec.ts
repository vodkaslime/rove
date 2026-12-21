import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, truncate, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { webImageServer } from './fixtures/web-image-server.js'
import { type InlineImageProps } from '../packages/editor/src/shared/document-inline-images.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { NativeDocumentCodec } from '../packages/editor/src/host/native-document.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { note, paragraph } from './native-document-fixture.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { DocumentRecovery } from '../packages/editor/src/client/documents.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const locales = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales')
for (const scope of ['primary', 'private'] as const) test(`${scope} native table image insertion retains cell content, preview cancellation, original history and offline files`, async () => {
  test.setTimeout(240000)
  const server = await webImageServer()
  const root = await mkdtemp(join(tmpdir(), 'rove-table-image-insertion-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  const localBytes = clipboardPng([20, 180, 100])
  const localPath = 'Notes/assets/' + createHash('sha256').update(localBytes).digest('hex') + '/local.png'
  const webPath = 'Notes/assets/' + createHash('sha256').update(server.bytes).digest('hex') + '/picture.png'
  for (const directory of [profile, evidence, join(root, 'Notes/assets')]) await mkdir(directory, { recursive: true })
  const sourceFile = join(root, 'local.png'); await writeFile(sourceFile, localBytes)
  const oversized = join(root, 'oversized.png')
  await writeFile(oversized, ''); await truncate(oversized, 256 * 1024 * 1024 + 1)
  const original = note([paragraph('before', 'Original paragraph'), { id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [300, 220], headerRows: 1, rows: [
    { cells: [[{ type: 'text', text: 'Picture', styles: {} }], [{ type: 'text', text: 'Neighbor', styles: {} }]] },
    { cells: [[{ type: 'text', text: 'Before ', styles: {} }, { type: 'link', href: 'https://example.com/details', content: [{ type: 'text', text: 'Retained link', styles: { bold: true } }] }, { type: 'text', text: ' after', styles: {} }], []] },
    { cells: [{ type: 'tableCell', props: { colspan: 2, textAlignment: 'right' }, content: [{ type: 'text', text: 'Merged content', styles: { italic: true } }] }] },
  ] } }, paragraph('after', 'Retained tail')])
  const imagesIn = (blocks: DocumentBlock[]) => {
    const values: InlineImageProps[] = []
    const visit = (value: unknown) => {
      if (!value || typeof value !== 'object') return
      if (Array.isArray(value)) { value.forEach(visit); return }
      const row = value as Record<string, unknown>
      if (row.type === 'roveInlineImage') values.push(row.props as InlineImageProps)
      else Object.values(row).forEach(visit)
    }
    visit(blocks); return values
  }
  const path = join(root, 'Notes/writing.rove.json'), settings = join(profile, 'settings.json'), originalBytes = JSON.stringify(original)
  await writeFile(path, originalBytes); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '', HTTP_PROXY: server.proxy, HTTPS_PROXY: server.proxy, NO_PROXY: 'localhost,127.0.0.1', http_proxy: server.proxy, https_proxy: server.proxy, no_proxy: 'localhost,127.0.0.1', ALL_PROXY: '', all_proxy: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], browserRequests: string[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'private' ? comments().locator('[data-suggestion-editor]') : shell().locator('[data-document-editor]').first()
  const showComments = async () => { if (!await comments().isVisible()) await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await page.route('http://images.example/**', route => { browserRequests.push(route.request().url()); return route.abort() }); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, t('Text editor'))
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1100, 900) })
    first = false
  }
  const pictures = () => owner().locator('[data-document-inline-image]')
  const read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const snapshot = async (): Promise<DocumentBlock[]> => scope === 'primary' ? (await read()).blocks : page.evaluate(id => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('rove.documents.pending.v2.')) {
      const value = JSON.parse(localStorage.getItem(key)!) as DocumentRecovery
      const draft = Object.values(value.commentDrafts ?? {}).find(draft => draft.documentId === id && draft.slot === 0)
      if (draft?.blockSuggestion) return draft.blockSuggestion.blocks
    }
    return []
  }, original.id)
  const pixels = async (image: Locator, color: number[]) => {
    await expect(image).toHaveJSProperty('naturalWidth', 160)
    await expect.poll(() => image.evaluate(node => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const context = canvas.getContext('2d')!; context.drawImage(node as HTMLImageElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]
    })).toEqual([...color, 255])
  }
  const table = () => owner().locator('.bn-editor table')
  const cell = (row: number, col: number) => table().locator('tr').nth(row).locator('td,th').nth(col)
  const cellPixels = async (row: number, col: number, color: number[]) => {
    await cell(row, col).scrollIntoViewIfNeeded()
    await pixels(cell(row, col).locator('[data-document-inline-image] img'), color)
  }
  const begin = async (row = 1, col = 0, keyboard = false) => {
    await cell(row, col).scrollIntoViewIfNeeded()
    await cell(row, col).hover()
    const handle = owner().getByRole('button', { name: t('Cell actions'), exact: true })
    await handle.click(); await expect(handle).toHaveAttribute('aria-expanded', 'true')
    const dictionary = chinese ? locales.zh : locales.en
    if (row === 2) await expect(page.getByRole('menuitem', { name: dictionary.table_handle.split_cell_menuitem, exact: true })).toBeVisible()
    const insert = page.getByRole('menuitem', { name: t('Insert image'), exact: true })
    if (keyboard) { await insert.focus(); await insert.press('Enter') } else await insert.click()
    const dialog = page.getByRole('dialog', { name: t('Insert image'), exact: true })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: t('Insert image'), exact: true })).toBeDisabled()
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    return dialog
  }
  const choose = async (dialog: Locator) => {
    const chooser = page.waitForEvent('filechooser')
    await dialog.getByRole('button', { name: t('Choose image'), exact: true }).click()
    await (await chooser).setFiles(sourceFile)
    await pixels(dialog.locator('img'), [20, 180, 100])
  }
  const details = async (dialog: Locator, alt: string, width: string, height: string) => {
    await dialog.getByLabel(t('Alternative text'), { exact: true }).fill(alt)
    await dialog.getByRole('textbox', { name: t('Image caption'), exact: true }).fill(alt + ' caption')
    await dialog.getByLabel(t('Image width'), { exact: true }).fill(width)
    await dialog.getByLabel(t('Image height'), { exact: true }).fill(height)
  }
  const apply = async (dialog: Locator) => {
    await dialog.getByRole('button', { name: t('Insert image'), exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
  const unchangedContent = (before: DocumentBlock[], after: DocumentBlock[]) => {
    const withoutImages = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.filter(item => item?.type !== 'roveInlineImage').map(withoutImages)
      if (!value || typeof value !== 'object') return value
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutImages(item)]))
    }
    // Native tables normalize shorthand cells and implicit default props after
    // editing. Compare the complete canonical structure, including marks/layout.
    const retained = withoutImages(after) as DocumentBlock[]
    expect(new NativeDocumentCodec({ ...original, blocks: retained }).node.toJSON()).toEqual(new NativeDocumentCodec({ ...original, blocks: before }).node.toJSON())
    expect(after.filter(block => block.id !== 'table')).toEqual(before.filter(block => block.id !== 'table'))
  }
  const action = async (name: keyof typeof en) => {
    const menu = shell().getByLabel(t('Document actions'), { exact: true })
    await menu.click()
    await menu.locator('..').getByRole('button', { name: t(name), exact: true }).click()
  }
  try {
    await launch()
    if (scope === 'private') {
      await shell().locator('[data-document-editor] [data-node-type="blockContainer"][data-id="table"]').hover()
      await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
      await page.getByRole('menuitem', { name: t('Suggest block changes'), exact: true }).click()
    }
    const baseline = await snapshot(); expect(baseline.length).toBeGreaterThan(0)
    let dialog = await begin(1, 0, true)
    await choose(dialog)
    expect(await readFile(join(root, localPath)).catch(() => null)).toBeNull(); expect(await snapshot()).toEqual(baseline)
    await dialog.getByRole('button', { name: t('Clear selected image'), exact: true }).click()
    await expect(dialog.locator('img')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: t('Insert image'), exact: true })).toBeDisabled()
    await dialog.locator('input[type=file]').setInputFiles(oversized)
    await expect(dialog.getByRole('alert')).toHaveText(t('Choose an attachment up to 256 MiB.'))
    await choose(dialog); await expect(dialog.getByRole('alert')).toHaveCount(0)
    await details(dialog, 'Local picture', '210', '105')
    await page.screenshot({ path: join(evidence, '01-local-candidate.png') })
    await dialog.getByRole('button', { name: t('Cancel'), exact: true }).click(); await expect(dialog).toHaveCount(0)
    expect(await snapshot()).toEqual(baseline); expect(await readFile(join(root, localPath)).catch(() => null)).toBeNull()
    dialog = await begin(); await choose(dialog); await dialog.press('Escape'); await expect(dialog).toHaveCount(0)
    expect(await snapshot()).toEqual(baseline)
    dialog = await begin(); await choose(dialog); await details(dialog, 'Local picture', '210', '105')
    await writeFile(dirname(join(root, localPath)), 'Deliberate import obstruction.')
    await dialog.getByRole('button', { name: t('Insert image'), exact: true }).click()
    await expect(dialog.getByRole('alert')).toHaveText(t('The image could not be uploaded. Try again.'))
    await pixels(dialog.locator('img'), [20, 180, 100]); expect(await snapshot()).toEqual(baseline)
    await rm(dirname(join(root, localPath))); await apply(dialog)
    await expect.poll(async () => imagesIn(await snapshot()).length).toBe(1)
    const local = await snapshot()
    unchangedContent(baseline, local)
    expect(imagesIn(local)[0]).toEqual({ url: 'rove-asset:' + encodeURIComponent(localPath) + '#image%2Fpng', alt: 'Local picture', caption: 'Local picture caption', width: 210, height: 105, href: '' })
    expect(await readFile(join(root, localPath))).toEqual(localBytes)
    await pixels(pictures().first().locator('img'), [20, 180, 100])
    await expect(pictures().first().locator('img')).toHaveCSS('height', '105px')
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(originalBytes)
    await owner().locator('.bn-editor').press('Control+z'); await expect.poll(snapshot).toEqual(baseline)
    await expect(pictures()).toHaveCount(0)
    await owner().locator('.bn-editor').press('Control+Shift+z'); await expect.poll(snapshot).toEqual(local)
    dialog = await begin(1, 1)
    await dialog.locator('summary').filter({ hasText: t('Image URL') }).click()
    await dialog.getByRole('textbox', { name: t('Image URL'), exact: true }).fill('http://images.example/picture.png')
    await dialog.getByRole('button', { name: t('Download image'), exact: true }).click()
    await pixels(dialog.locator('img'), [30, 90, 220]); await expect(dialog.locator('details')).not.toHaveAttribute('open')
    expect(await readFile(join(root, webPath)).catch(() => null)).toBeNull(); expect(await snapshot()).toEqual(local)
    await details(dialog, 'Web picture', '160', '80'); await apply(dialog)
    await expect.poll(async () => imagesIn(await snapshot()).length).toBe(2)
    const web = await snapshot(); unchangedContent(baseline, web)
    await cellPixels(1, 1, [30, 90, 220]); expect(await readFile(join(root, webPath))).toEqual(server.bytes)
    await owner().locator('.bn-editor').press('Control+z'); await expect.poll(snapshot).toEqual(local)
    await owner().locator('.bn-editor').press('Control+Shift+z'); await expect.poll(snapshot).toEqual(web)
    dialog = await begin(2, 0); await choose(dialog); await details(dialog, 'Merged picture', '120', '60'); await apply(dialog)
    await expect.poll(async () => imagesIn(await snapshot()).length).toBe(3)
    const saved = await snapshot(); unchangedContent(baseline, saved)
    await expect(cell(2, 0)).toHaveAttribute('colspan', '2'); await expect(cell(2, 0)).toHaveCSS('text-align', 'right')
    await expect(cell(1, 0).getByRole('link')).toHaveAttribute('href', 'https://example.com/details')
    await cellPixels(2, 0, [20, 180, 100])
    await owner().locator('.bn-editor').press('Control+z'); await expect.poll(snapshot).toEqual(web)
    await owner().locator('.bn-editor').press('Control+Shift+z'); await expect.poll(snapshot).toEqual(saved)
    await page.screenshot({ path: join(evidence, '02-inserted-images.png') })
    expect(server.requests).toHaveLength(1); expect(browserRequests).toEqual([]); server.available(false)
    await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await expect.poll(snapshot).toEqual(saved)
    await cellPixels(1, 0, [20, 180, 100]); await cellPixels(1, 1, [30, 90, 220])
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    dialog = await begin(0, 0, true)
    await dialog.locator('input[type=file]').setInputFiles(oversized)
    await expect(dialog.getByRole('alert')).toHaveText(t('Choose an attachment up to 256 MiB.'))
    await choose(dialog)
    await expect(dialog.getByRole('button', { name: t('Insert image'), exact: true })).toBeInViewport()
    await expect(dialog.getByRole('button', { name: t('Close image panel'), exact: true })).toBeInViewport()
    await page.screenshot({ path: join(evidence, '03-narrow-chinese-insertion.png') })
    await dialog.getByRole('button', { name: t('Cancel'), exact: true }).click(); expect(await snapshot()).toEqual(saved)
    if (scope === 'private') {
      expect(await readFile(path, 'utf8')).toBe(originalBytes)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
      await expect.poll(async () => imagesIn((await read()).blocks)).toEqual(imagesIn(saved))
      await comments().getByRole('button', { name: t('Close document panel'), exact: true }).click()
    }
    const final = await read(); unchangedContent(original.blocks, final.blocks)
    await action('Reading mode')
    const primary = shell().locator('[data-document-editor]')
    await expect(primary.locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await primary.locator('td').first().hover()
    await expect(primary.getByRole('button', { name: t('Cell actions'), exact: true })).toBeHidden()
    await expect(primary.getByRole('button', { name: t('Image details'), exact: true })).toHaveCount(0)
    await action('Edit document')
    await action('Export document')
    const exporting = page.getByRole('dialog', { name: t('Export document'), exact: true })
    await exporting.getByLabel(t('Export format'), { exact: true }).selectOption('html')
    const archive = join(evidence, 'offline-html.zip')
    await (await app!.browserWindow(page)).evaluate((win, file) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(file)) }, archive)
    await exporting.getByRole('button', { name: t('Download package'), exact: true }).click()
    await expect.poll(() => readFile(archive).then(bytes => bytes.length, () => 0)).toBeGreaterThan(100)
    const files = readDocumentArchive(await readFile(archive)), exported = join(evidence, 'offline-html')
    for (const [name, bytes] of Object.entries(files)) { await mkdir(dirname(join(exported, name)), { recursive: true }); await writeFile(join(exported, name), bytes) }
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(exported, 'document.html'))
    const consumer = await opened; expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await expect(consumer.locator('td img')).toHaveCount(3)
    await pixels(consumer.locator('td img').nth(0), [20, 180, 100]); await pixels(consumer.locator('td img').nth(1), [30, 90, 220]); await pixels(consumer.locator('td img').nth(2), [20, 180, 100])
    await expect(consumer.locator('td img').first()).toHaveCSS('height', '105px')
    await expect(consumer.locator('td[colspan="2"]')).toContainText('Merged content')
    await expect(consumer.locator('td a')).toHaveAttribute('href', 'https://example.com/details')
    await expect(consumer.locator('td').first()).toContainText('Before'); await expect(consumer.locator('td').first()).toContainText('after')
    await consumer.screenshot({ path: join(evidence, '04-independent-offline-html.png') }); await consumer.close()
    expect(server.requests).toHaveLength(1); expect(browserRequests).toEqual([]); expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document.json'), await readFile(path))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, localPath, webPath, before: baseline, after: saved, requests: server.requests, browserRequests, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await app?.close(); await server.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
