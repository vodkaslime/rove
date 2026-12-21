import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { pendingAttachments } from '../packages/editor/src/shared/document-attachments.js'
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
for (const scope of ['primary', 'private'] as const) test(`${scope} native table cells receive actual clipboard images and file-manager batches with original recovery and offline files`, async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-drop-native-image-intake-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  const source = join(root, 'Source files'), bytes = [clipboardPng([20, 180, 100]), clipboardPng([240, 110, 30]), clipboardPng([30, 90, 220]), clipboardPng([150, 30, 180])]
  const names = ['01 first.png', '02 second.png']
  for (const directory of [profile, evidence, source, join(root, 'Notes/assets')]) await mkdir(directory, { recursive: true })
  for (const [index, name] of names.entries()) await writeFile(join(source, name), bytes[index]!)
  let obstruction = ''
  const clipboardInputs: Buffer[] = []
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
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], drops: unknown[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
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
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setBounds({ x: 0, y: 30, width: 900, height: 880 }) })
    first = false
    await page.evaluate(() => {
      const events: unknown[] = []; Reflect.set(window, 'nativeTableImageDrops', events)
      document.addEventListener('drop', event => { events.push({ trusted: event.isTrusted, cell: !!(event.target as Element)?.closest('td,th'), private: !!(event.target as Element)?.closest('[data-suggestion-editor]'), files: [...event.dataTransfer?.files ?? []].map(file => ({ name: file.name, bytes: file.size })) }) }, true)
    })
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
  let manager: ReturnType<typeof spawn> | undefined, managerLog = '', next = 0
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  const command = (command: string, args: Record<string, unknown> = {}) => new Promise<unknown>((resolve, reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(new Error('Native file-manager command timed out: ' + command)) }, 25000)
    pending.set(id, { resolve(value) { clearTimeout(timer); resolve(value) }, reject(error) { clearTimeout(timer); reject(error) } })
    manager!.stdin!.write(JSON.stringify({ id, command, ...args }) + '\n')
  })
  const closeManager = async () => {
    if (!manager || manager.exitCode !== null || manager.signalCode !== null) return
    const child = manager; manager = undefined
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))
    child.stdin!.end(JSON.stringify({ id: ++next, command: 'close' }) + '\n')
    const timer = setTimeout(() => child.kill('SIGTERM'), 10000)
    try { await exited } finally { clearTimeout(timer) }
  }
  const startManager = async () => {
    manager = spawn('/usr/bin/python3', [resolve('tests/fixtures/document-file-drop.py'), source], { env: { ...process.env, GSK_RENDERER: 'cairo' }, stdio: ['pipe', 'pipe', 'pipe'] })
    manager.stderr!.on('data', chunk => { managerLog = (managerLog + chunk).slice(-24000) })
    const rejectPending = (error: Error) => { for (const request of pending.values()) request.reject(error); pending.clear() }
    manager.on('error', rejectPending); manager.on('exit', code => rejectPending(new Error('Native file manager exited: ' + code)))
    const lines = createInterface({ input: manager.stdout! })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Native file manager startup timed out.\n' + managerLog)), 35000)
      manager!.once('exit', code => { clearTimeout(timer); reject(new Error('Native file manager exited: ' + code + '\n' + managerLog)) })
      lines.on('line', line => { const value = JSON.parse(line); if (value.ready) { clearTimeout(timer); resolve() } else { const request = pending.get(value.id); pending.delete(value.id); if (value.error) request?.reject(new Error(value.error)); else request?.resolve(value.result) } })
    })
    await command('screenshot', { path: join(evidence, 'file-manager.png') })
  }
  const drag = async () => {
    const target = cell(1, 0); await target.scrollIntoViewIfNeeded()
    const box = (await target.boundingBox())!, bounds = await (await app!.browserWindow(page)).evaluate(win => win.getContentBounds())
    await command('drag', { name: names[0], all: true, selectionScreenshot: join(evidence, 'file-selection.png'), source: { x: 147, y: 144 }, x: bounds.x + box.x + Math.min(60, box.width / 2), y: bounds.y + box.y + Math.min(24, box.height / 2) })
  }
  const canonical = (blocks: DocumentBlock[]) => new NativeDocumentCodec({ ...original, blocks }).node.toJSON()
  const undo = async (blocks: DocumentBlock[]) => { await owner().locator('.bn-editor').press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(blocks)) }
  const redo = async (blocks: DocumentBlock[]) => { await owner().locator('.bn-editor').press('Control+Shift+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(blocks)) }
  const loaded = (count: number) => expect.poll(async () => imagesIn(await snapshot()).filter(image => image.url.startsWith('rove-asset:')).length).toBe(count)
  const paste = async (row: number, col: number, data: Buffer, wait: () => Promise<void>, before?: (delivered: Buffer) => Promise<void>) => {
    await cell(row, col).scrollIntoViewIfNeeded(); await cell(row, col).locator('p').click(); await page.keyboard.press('End')
    const prior = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length).map(async item => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      await app!.evaluate(({ clipboard, ClipboardItem }, value) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(value)], { type: 'image/png' }) })]), [...data])
      // Native clipboard image transport may re-encode PNGs. Preserve the
      // actual system payload and independently assert the original pixels.
      const delivered = Buffer.from(await app!.evaluate(async ({ clipboard }) => {
        const item = (await clipboard.read()).find(item => item.types.includes('image/png'))!
        return [...new Uint8Array(await (await item.getType('image/png')).arrayBuffer())]
      }))
      clipboardInputs.push(delivered)
      await writeFile(join(evidence, `clipboard-${clipboardInputs.length}.png`), delivered)
      await before?.(delivered)
      await page.keyboard.press('Control+v'); await wait()
    } finally { await app!.evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), prior); await prior.dispose() }
  }
  const assets = async () => {
    const images = imagesIn(await snapshot())
    for (const image of images) {
      const asset = documentAsset(image.url); expect(asset).toBeDefined()
      const content = await readFile(join(root, asset!.path)); expect([...bytes.slice(0, 2), ...clipboardInputs].some(value => value.equals(content))).toBe(true)
    }
    return images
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
    await paste(1, 1, bytes[2]!, () => loaded(1))
    const pasted = await snapshot(); unchangedContent(baseline, pasted)
    await cellPixels(1, 1, [30, 90, 220]); await assets()
    await undo(baseline); await redo(pasted)
    await page.screenshot({ path: join(evidence, '01-pasted-image.png') })
    await startManager(); await drag(); await loaded(3)
    const dropped = await snapshot(); unchangedContent(baseline, dropped)
    await cell(1, 0).scrollIntoViewIfNeeded()
    await pixels(cell(1, 0).locator('[data-document-inline-image] img').nth(0), [20, 180, 100])
    await pixels(cell(1, 0).locator('[data-document-inline-image] img').nth(1), [240, 110, 30])
    const events = await page.evaluate(() => Reflect.get(window, 'nativeTableImageDrops'))
    expect(events).toEqual([{ trusted: true, cell: true, private: scope === 'private', files: names.map((name, index) => ({ name, bytes: bytes[index]!.length })) }]); drops.push(...events)
    await closeManager(); await undo(pasted); await redo(dropped); await assets()
    await page.screenshot({ path: join(evidence, '02-dropped-images.png') })
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(originalBytes)
    await paste(2, 0, bytes[3]!, async () => {
      await expect.poll(async () => pendingAttachments(await snapshot()).length).toBe(1)
      await expect(shell().getByRole('button', { name: t('Retry attachment import'), exact: true })).toBeVisible()
    }, async delivered => {
      obstruction = join(root, 'Notes/assets', createHash('sha256').update(delivered).digest('hex'))
      await writeFile(obstruction, 'Deliberate import obstruction.')
    })
    await shell().getByRole('button', { name: t('Retry attachment import'), exact: true }).click()
    await expect(shell().getByRole('alert')).toContainText(t('The uploaded attachment is retained. Retry importing it.'))
    await expect.poll(async () => pendingAttachments(await snapshot()).length).toBe(1)
    const pending = await snapshot()
    await writeFile(join(evidence, 'pending-document-blocks.json'), JSON.stringify(pending, null, 2))
    await app!.close(); app = undefined
    await rm(obstruction); await rm(source, { recursive: true })
    await launch(); if (scope === 'private') await showComments()
    await loaded(4); await expect.poll(async () => pendingAttachments(await snapshot())).toEqual([])
    await cellPixels(2, 0, [150, 30, 180]); await assets()
    const saved = await snapshot(); unchangedContent(baseline, saved)
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await cell(2, 0).scrollIntoViewIfNeeded(); await cell(2, 0).hover()
    await expect(cell(2, 0).getByRole('button', { name: t('Image details'), exact: true })).toBeVisible()
    await page.screenshot({ path: join(evidence, '03-narrow-chinese-recovery.png') })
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
    await expect(consumer.locator('td img')).toHaveCount(4)
    for (const [index, color] of [[20, 180, 100], [240, 110, 30], [30, 90, 220], [150, 30, 180]].entries()) await pixels(consumer.locator('td img').nth(index), color)
    await expect(consumer.locator('td[colspan="2"]')).toContainText('Merged content')
    // Dropping inside the linked label splits it around the image batch while
    // preserving the destination, bold marks and complete label on both sides.
    const links = consumer.locator('td a')
    expect((await links.allTextContents()).join('')).toBe('Retained link')
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute('href', 'https://example.com/details')
      expect(await link.evaluate(node => !!node.closest('strong,b'))).toBe(true)
    }
    await expect(consumer.locator('td').first()).toContainText('Before'); await expect(consumer.locator('td').first()).toContainText('after')
    await consumer.screenshot({ path: join(evidence, '04-independent-offline-html.png') }); await consumer.close()
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document.json'), await readFile(path))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, before: baseline, after: saved, drops, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await closeManager(); await page?.mouse.up().catch(() => {}); await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
