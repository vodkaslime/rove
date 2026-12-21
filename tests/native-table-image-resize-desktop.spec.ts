import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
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
for (const scope of ['primary', 'private'] as const) test(`${scope} native table images resize with pointer and keyboard, preserve history and recover locally`, async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-table-image-resize-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  const localBytes = clipboardPng([20, 180, 100])
  const localPath = 'Notes/assets/' + createHash('sha256').update(localBytes).digest('hex') + '/local.png'
  for (const directory of [profile, evidence, dirname(join(root, localPath))]) await mkdir(directory, { recursive: true })
  await writeFile(join(root, localPath), localBytes)
  const image = (alt: string, width: number, height = 0) => ({ type: 'roveInlineImage', props: { url: 'rove-asset:' + encodeURIComponent(localPath) + '#image%2Fpng', alt, caption: alt + ' caption', width, height, href: '' } })
  const original = note([paragraph('before', 'Original paragraph'), { id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [300, 220], headerRows: 1, rows: [
    { cells: [[{ type: 'text', text: 'Picture', styles: {} }], [{ type: 'text', text: 'Neighbor', styles: {} }]] },
    { cells: [[{ type: 'text', text: 'Before ', styles: {} }, { type: 'link', href: 'https://example.com/details', content: [{ type: 'text', text: 'Retained link', styles: { bold: true } }] }, { type: 'text', text: ' after', styles: {} }, image('First', 160, 80)], [image('Automatic', 90)]] },
    { cells: [{ type: 'tableCell', props: { colspan: 2, textAlignment: 'right' }, content: [{ type: 'text', text: 'Merged content', styles: { italic: true } }, image('Merged', 120, 60)] }] },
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
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], presentation: unknown[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'private' ? comments().locator('[data-suggestion-editor]') : shell().locator('[data-document-editor]').first()
  const showComments = async () => { if (!await comments().isVisible()) await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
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
  const slider = (index = 0) => pictures().nth(index).getByRole('slider', { name: t('Resize image'), exact: true })
  const widths = async () => imagesIn(await snapshot()).map(value => [value.width, value.height])
  const controls = () => pictures().first().evaluate(node => [...node.querySelectorAll('button')].map(button => {
    const style = getComputedStyle(button)
    return { font: style.font, background: style.backgroundColor, color: style.color, border: style.border,
      width: style.width, height: style.height, padding: style.padding, cursor: style.cursor }
  }))
  const undo = async (blocks: DocumentBlock[]) => { await owner().locator('.bn-editor').press('Control+z'); await expect.poll(snapshot).toEqual(blocks) }
  const redo = async (blocks: DocumentBlock[]) => { await owner().locator('.bn-editor').press('Control+Shift+z'); await expect.poll(snapshot).toEqual(blocks) }
  const drag = async (delta: number) => {
    await pictures().first().scrollIntoViewIfNeeded(); await pictures().first().hover()
    const box = (await slider().boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + delta, y, { steps: 8 })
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
    expect(new NativeDocumentCodec({ ...original, blocks: retained }).node.toJSON()).toEqual(new NativeDocumentCodec({ ...original, blocks: withoutImages(before) as DocumentBlock[] }).node.toJSON())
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
    await cellPixels(1, 0, [20, 180, 100])
    await expect.poll(widths).toEqual([[160, 80], [90, 0], [120, 60]])
    await pictures().first().hover(); await slider().click(); expect(await snapshot()).toEqual(baseline)
    await drag(40); expect(await snapshot()).toEqual(baseline)
    await expect(slider()).toHaveAttribute('aria-valuenow', '200')
    await expect(pictures().first().locator('img')).toHaveCSS('height', '100px')
    await page.mouse.up(); await expect.poll(widths).toEqual([[200, 100], [90, 0], [120, 60]])
    const resized = await snapshot(); unchangedContent(baseline, resized)
    expect(imagesIn(resized)[0]).toEqual({ ...imagesIn(baseline)[0], width: 200, height: 100 })
    expect(imagesIn(resized).slice(1)).toEqual(imagesIn(baseline).slice(1))
    await undo(baseline); await redo(resized)
    await slider().focus(); await slider().press('ArrowRight')
    await expect.poll(widths).toEqual([[210, 105], [90, 0], [120, 60]]); await expect(slider()).toBeFocused()
    const keyed = await snapshot()
    await slider().press('Shift+ArrowLeft'); await expect.poll(widths).toEqual([[209, 105], [90, 0], [120, 60]])
    const fine = await snapshot(); await undo(keyed); await undo(resized); await redo(keyed); await redo(fine); await undo(keyed)
    await drag(-60); expect(await snapshot()).toEqual(keyed)
    await page.keyboard.press('Escape'); await page.mouse.up(); expect(await snapshot()).toEqual(keyed)
    await expect(pictures().first().locator('img')).toHaveCSS('height', '105px')
    await slider(1).focus(); await slider(1).press('ArrowRight'); await expect.poll(widths).toEqual([[210, 105], [100, 0], [120, 60]])
    const automatic = await snapshot(); await undo(keyed); await redo(automatic)
    await pictures().first().hover(); await pictures().first().getByRole('button', { name: t('Image details'), exact: true }).click()
    const details = page.getByRole('dialog', { name: t('Image details'), exact: true })
    await details.getByRole('button', { name: t('Reset image size'), exact: true }).click()
    await details.getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(details).toHaveCount(0)
    await expect.poll(widths).toEqual([[0, 0], [100, 0], [120, 60]])
    await undo(automatic)
    await pictures().first().scrollIntoViewIfNeeded(); await slider().focus()
    presentation.push(await controls())
    await page.screenshot({ path: join(evidence, '01-resized-images.png') })
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(originalBytes)
    const saved = await snapshot()
    await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await expect.poll(snapshot).toEqual(saved)
    await cellPixels(1, 0, [20, 180, 100]); await cellPixels(1, 1, [20, 180, 100])
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await pictures().first().scrollIntoViewIfNeeded(); await slider().focus()
    await expect(slider()).toBeInViewport(); await expect(slider()).toHaveAttribute('aria-valuenow', '210')
    await slider().press('Shift+ArrowRight'); await expect.poll(widths).toEqual([[211, 106], [100, 0], [120, 60]])
    await undo(saved); await slider().focus()
    presentation.push(await controls())
    await page.screenshot({ path: join(evidence, '02-narrow-chinese-resize.png') })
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
    await expect(primary.getByRole('slider', { name: t('Resize image'), exact: true })).toHaveCount(0)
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
    await pixels(consumer.locator('td img').nth(0), [20, 180, 100]); await pixels(consumer.locator('td img').nth(1), [20, 180, 100]); await pixels(consumer.locator('td img').nth(2), [20, 180, 100])
    await expect(consumer.locator('td img').first()).toHaveCSS('height', '105px')
    await expect(consumer.locator('td[colspan="2"]')).toContainText('Merged content')
    await expect(consumer.locator('td a')).toHaveAttribute('href', 'https://example.com/details')
    await expect(consumer.locator('td').first()).toContainText('Before'); await expect(consumer.locator('td').first()).toContainText('after')
    await consumer.screenshot({ path: join(evidence, '03-independent-offline-html.png') }); await consumer.close()
    expect(await readFile(join(root, localPath))).toEqual(localBytes); expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document.json'), await readFile(path))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, localPath, before: baseline, after: saved, presentation, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await page?.mouse.up().catch(() => {}); await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
