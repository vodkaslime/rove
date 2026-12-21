import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, truncate, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { webImageServer } from './fixtures/web-image-server.js'
import { inlineImage, type InlineImageProps } from '../packages/editor/src/shared/document-inline-images.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { note, paragraph } from './native-document-fixture.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { DocumentRecovery } from '../packages/editor/src/client/documents.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} native table image details preserve neighboring content, original uploads and offline portability`, async () => {
  test.setTimeout(240000)
  const server = await webImageServer()
  const root = await mkdtemp(join(tmpdir(), 'rove-native-table-image-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  const oldBytes = clipboardPng([20, 180, 100]), newBytes = clipboardPng([230, 100, 30])
  const oldPath = 'Notes/assets/' + createHash('sha256').update(oldBytes).digest('hex') + '/original.png'
  const newPath = 'Notes/assets/' + createHash('sha256').update(newBytes).digest('hex') + '/replacement.png'
  for (const directory of [profile, evidence, join(root, oldPath, '..')]) await mkdir(directory, { recursive: true })
  await writeFile(join(root, oldPath), oldBytes)
  const oversized = join(root, 'oversized.png')
  await writeFile(oversized, ''); await truncate(oversized, 256 * 1024 * 1024 + 1)
  const oldUrl = 'rove-asset:' + encodeURIComponent(oldPath) + '#image%2Fpng'
  const original = note([paragraph('before', 'Original paragraph'), { id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [300, 220], headerRows: 1, rows: [
    { cells: [[{ type: 'text', text: 'Picture', styles: {} }], [{ type: 'text', text: 'Neighbor', styles: {} }]] },
    { cells: [[{ type: 'text', text: 'Before ', styles: {} }, inlineImage({ url: oldUrl, alt: 'Original description', caption: 'Original caption', width: 160, height: 80, href: 'https://example.com/details' }), { type: 'text', text: ' after', styles: {} }],
      [inlineImage({ url: oldUrl, alt: 'Unchanged neighbor', width: 90 }), { type: 'text', text: ' Keep', styles: { bold: true } }]] },
  ] } }, paragraph('after', 'Retained tail')])
  const imageIn = (blocks: DocumentBlock[], index = 0) => {
    const values: InlineImageProps[] = []
    const visit = (value: unknown) => {
      if (!value || typeof value !== 'object') return
      if (Array.isArray(value)) { value.forEach(visit); return }
      const row = value as Record<string, unknown>
      if (row.type === 'roveInlineImage') values.push(row.props as InlineImageProps)
      else Object.values(row).forEach(visit)
    }
    visit(blocks); return values[index]!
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
  const openDetails = async (original = false) => {
    await pictures().first().hover()
    await pictures().first().getByRole('button', { name: t(original ? 'View original image' : 'Image details'), exact: true }).click()
    return page.getByRole('dialog', { name: t(original ? 'Original image' : 'Image details'), exact: true })
  }
  const choose = async (dialog: Locator) => {
    await dialog.locator('input[type=file]').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: newBytes })
    await pixels(dialog.locator('img'), [230, 100, 30])
  }
  const dialogStyles = (dialog: Locator) => dialog.evaluate(root => {
    const controls = { dialog: root, heading: root.querySelector('header strong')!, close: root.querySelector('header button')!,
      description: root.querySelector('input:not([type=file])')!, caption: root.querySelector('textarea')!, summary: root.querySelector('summary')!, apply: root.querySelector('button[type=submit]')! }
    return Object.fromEntries(Object.entries(controls).map(([name, node]) => {
      const style = getComputedStyle(node)
      return [name, { font: style.font, color: style.color, background: style.backgroundColor, border: style.border, borderRadius: style.borderRadius, padding: style.padding, lineHeight: style.lineHeight }]
    }))
  })
  try {
    await launch()
    if (scope === 'private') {
      await shell().locator('[data-document-editor] [data-node-type="blockContainer"][data-id="table"]').hover()
      await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
      await page.getByRole('menuitem', { name: t('Suggest block changes'), exact: true }).click()
    }
    await pixels(pictures().first().locator(':scope > a > img, :scope > img'), [20, 180, 100])
    const baseline = await snapshot(); expect(baseline.length).toBeGreaterThan(0)
    const keyboardDetails = pictures().first().getByRole('button', { name: t('Image details'), exact: true })
    await keyboardDetails.focus(); await page.keyboard.press('Enter')
    const keyboardDialog = page.getByRole('dialog', { name: t('Image details'), exact: true })
    await expect(keyboardDialog).toBeVisible(); await keyboardDialog.press('Escape'); await expect(keyboardDialog).toHaveCount(0)
    let dialog = await openDetails(true)
    await pixels(dialog.locator('img'), [20, 180, 100]); await expect(dialog).toContainText('160 × 80')
    await dialog.getByRole('button', { name: t('Close image panel'), exact: true }).click()
    dialog = await openDetails()
    await dialog.locator('input[type=file]').setInputFiles(oversized)
    await expect(dialog.getByRole('alert')).toHaveText(t('Choose an attachment up to 256 MiB.'))
    await pixels(dialog.locator('img'), [20, 180, 100]); expect(await snapshot()).toEqual(baseline)
    await expect(dialog.getByRole('button', { name: t('Keep current image'), exact: true })).toHaveCount(0)
    await choose(dialog); await expect(dialog.getByRole('alert')).toHaveCount(0)
    expect(await readFile(join(root, newPath)).catch(() => null)).toBeNull(); expect(await snapshot()).toEqual(baseline)
    const darkStyles = await dialogStyles(dialog)
    await page.screenshot({ path: join(evidence, '01-local-candidate.png') })
    await dialog.getByRole('button', { name: t('Keep current image'), exact: true }).click()
    await pixels(dialog.locator('img'), [20, 180, 100]); await expect(dialog.getByLabel(t('Image width'), { exact: true })).toHaveValue('160')
    await choose(dialog); await dialog.press('Escape'); await expect(dialog).toHaveCount(0)
    expect(await readFile(join(root, newPath)).catch(() => null)).toBeNull(); expect(await snapshot()).toEqual(baseline)
    dialog = await openDetails(); await choose(dialog)
    await dialog.getByLabel(t('Alternative text'), { exact: true }).fill('Replacement description')
    await dialog.getByRole('textbox', { name: t('Image caption'), exact: true }).fill('Replacement caption')
    await dialog.getByLabel(t('Image width'), { exact: true }).fill('240')
    await dialog.getByLabel(t('Image height'), { exact: true }).fill('110')
    await writeFile(dirname(join(root, newPath)), 'Deliberate import obstruction.')
    await dialog.getByRole('button', { name: t('Apply image details'), exact: true }).click()
    await expect(dialog.getByRole('alert')).toHaveText(t('The image could not be uploaded. Try again.'))
    expect(await snapshot()).toEqual(baseline); await rm(dirname(join(root, newPath)))
    await dialog.getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(dialog).toHaveCount(0)
    await expect.poll(async () => imageIn(await snapshot()).alt).toBe('Replacement description')
    let saved = await snapshot()
    const image = imageIn(saved)
    expect(image).toMatchObject({ alt: 'Replacement description', caption: 'Replacement caption', width: 240, height: 110, href: 'https://example.com/details',
      url: 'rove-asset:' + encodeURIComponent(newPath) + '#image%2Fpng' })
    expect(await readFile(join(root, newPath))).toEqual(newBytes); expect(await readFile(join(root, oldPath))).toEqual(oldBytes)
    await pixels(pictures().first().locator(':scope > a > img, :scope > img'), [230, 100, 30])
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(originalBytes)
    await owner().locator('.bn-editor').press('Control+z'); await expect.poll(snapshot).toEqual(baseline)
    await pixels(pictures().first().locator(':scope > a > img, :scope > img'), [20, 180, 100])
    await owner().locator('.bn-editor').press('Control+Shift+z'); await expect.poll(snapshot).toEqual(saved)
    await expect(pictures().first().locator(':scope > a > img')).toHaveCSS('height', '110px')
    expect(imageIn(saved, 1)).toEqual(imageIn(baseline, 1))
    await pixels(pictures().nth(1).locator('img'), [20, 180, 100])
    dialog = await openDetails()
    await dialog.getByRole('button', { name: t('Reset image size'), exact: true }).click()
    await expect(dialog.getByLabel(t('Image width'), { exact: true })).toHaveValue('')
    await expect(dialog.getByLabel(t('Image height'), { exact: true })).toHaveValue('')
    await dialog.getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(dialog).toHaveCount(0)
    await expect.poll(async () => [imageIn(await snapshot()).width, imageIn(await snapshot()).height]).toEqual([0, 0])
    await owner().locator('.bn-editor').press('Control+z'); await expect.poll(snapshot).toEqual(saved)
    dialog = await openDetails(); await dialog.locator('summary').filter({ hasText: t('Image URL') }).click()
    await dialog.getByRole('textbox', { name: t('Image URL'), exact: true }).fill('http://images.example/picture.png')
    await dialog.getByRole('button', { name: t('Download image'), exact: true }).click(); await pixels(dialog.locator('img'), [30, 90, 220])
    await expect(dialog.locator('details')).not.toHaveAttribute('open')
    expect(await snapshot()).toEqual(saved)
    await dialog.getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(dialog).toHaveCount(0)
    const webPath = 'Notes/assets/' + createHash('sha256').update(server.bytes).digest('hex') + '/picture.png'
    await expect.poll(async () => imageIn(await snapshot()).url).toContain(encodeURIComponent(webPath))
    saved = await snapshot(); expect(imageIn(saved, 1)).toEqual(imageIn(baseline, 1))
    expect(await readFile(join(root, webPath))).toEqual(server.bytes)
    await pixels(pictures().first().locator(':scope > a > img'), [30, 90, 220])
    expect(server.requests).toHaveLength(1); expect(browserRequests).toEqual([]); server.available(false)
    await page.screenshot({ path: join(evidence, '02-applied-image.png') })
    await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await expect.poll(snapshot).toEqual(saved); await pixels(pictures().first().locator(':scope > a > img, :scope > img'), [30, 90, 220])
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    dialog = await openDetails()
    await expect(dialog.getByLabel(t('Alternative text'), { exact: true })).toHaveValue('Replacement description')
    await dialog.locator('input[type=file]').setInputFiles(oversized)
    await expect(dialog.getByRole('alert')).toHaveText(t('Choose an attachment up to 256 MiB.'))
    await pixels(dialog.locator('img'), [30, 90, 220]); expect(await snapshot()).toEqual(saved)
    await expect(dialog.getByRole('button', { name: t('Apply image details'), exact: true })).toBeInViewport()
    await expect(dialog.getByRole('button', { name: t('Close image panel'), exact: true })).toBeInViewport()
    await writeFile(join(evidence, 'dialog-styles.json'), JSON.stringify({ dark: darkStyles, light: await dialogStyles(dialog) }, null, 2))
    await page.screenshot({ path: join(evidence, '03-narrow-chinese-details.png') })
    await dialog.getByRole('button', { name: t('Close image panel'), exact: true }).click()
    if (scope === 'private') {
      expect(await readFile(path, 'utf8')).toBe(originalBytes)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
      await expect.poll(async () => imageIn((await read()).blocks)).toEqual(imageIn(saved))
    }
    const final = await read()
    expect(final.blocks.filter(block => block.id !== 'table')).toEqual(original.blocks.filter(block => block.id !== 'table'))
    await shell().getByLabel(t('Document actions'), { exact: true }).click()
    await shell().getByRole('button', { name: t('Export document'), exact: true }).click()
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
    await pixels(consumer.locator('td img').first(), [30, 90, 220]); await pixels(consumer.locator('td img').nth(1), [20, 180, 100])
    await expect(consumer.locator('td img').first()).toHaveCSS('height', '110px')
    await expect(consumer.locator('td a').first()).toHaveAttribute('href', 'https://example.com/details')
    await expect(consumer.locator('td').first()).toContainText('Before'); await expect(consumer.locator('td').first()).toContainText('after')
    await consumer.screenshot({ path: join(evidence, '04-independent-offline-html.png') }); await consumer.close()
    expect(server.requests).toHaveLength(1); expect(browserRequests).toEqual([])
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document.json'), await readFile(path))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, oldPath, newPath, webPath, before: baseline, after: saved, requests: server.requests, browserRequests, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await app?.close(); await server.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
