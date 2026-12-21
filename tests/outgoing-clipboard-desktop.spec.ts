import { test, expect, _electron as electron, chromium, type ElectronApplication, type Page, type BrowserContext } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const { unzipSync } = createRequire(resolve('packages/editor/package.json'))('fflate') as { unzipSync(data: Uint8Array): Record<string, Uint8Array> }
test('copied Rove images and rich content remain usable in independent Chrome and Writer', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-copy-out-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/outgoing-clipboard-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true })
  const picture = clipboardPng(), digest = createHash('sha256').update(picture).digest('hex'), assetPath = 'Notes/assets/' + digest + '/diagram.png'
  await mkdir(join(root, 'Notes/assets', digest), { recursive: true }); await writeFile(join(root, assetPath), picture)
  const url = 'rove-asset:' + encodeURIComponent(assetPath) + '#image%2Fpng'
  const repeatedFile = Buffer.alloc(1024 * 1024, 42), repeatedDigest = createHash('sha256').update(repeatedFile).digest('hex'), repeatedPath = 'Notes/assets/' + repeatedDigest + '/repeated.bin'
  await mkdir(join(root, 'Notes/assets', repeatedDigest), { recursive: true }); await writeFile(join(root, repeatedPath), repeatedFile)
  const repeatedUrl = 'rove-asset:' + encodeURIComponent(repeatedPath) + '#application%2Foctet-stream'
  const text = (value: string, styles = {}) => [{ type: 'text', text: value, styles }]
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Portable clipboard', tags: [], properties: {}, createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', blocks: [
    { id: 'heading', type: 'heading', props: { level: 2 }, content: text('Portable mixed selection') },
    { id: 'paragraph', type: 'paragraph', content: [...text('Keep '), ...text('bold words', { bold: true }), ...text(' and '), ...text('italic words', { italic: true }), { type: 'link', href: 'https://example.com/docs', content: text(' source link') }] },
    { id: 'list', type: 'bulletListItem', content: text('First item'), children: [{ id: 'nested', type: 'bulletListItem', content: text('Nested item') }] },
    { id: 'image', type: 'image', props: { url, name: 'diagram.png', alt: 'Green diagram', caption: 'Local image', previewWidth: 160 } },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [text('Label'), text('Value')] }, { cells: [text('Alpha', { bold: true }), text('42')] }] } },
    { id: 'last', type: 'paragraph', content: text('Last paragraph.') },
  ] }
  const notePath = join(root, 'Notes/portable.rove.json'); await writeFile(notePath, JSON.stringify(note))
  const destinationPath = join(root, 'Notes/receiver.rove.json')
  await writeFile(destinationPath, JSON.stringify({ ...note, id: crypto.randomUUID(), title: 'Internal receiver', blocks: [{ id: 'empty', type: 'paragraph', content: [] }] }))
  const cellsPath = join(root, 'Notes/cells.rove.json')
  await writeFile(cellsPath, JSON.stringify({ ...note, id: crypto.randomUUID(), title: 'Cell selection', blocks: [
    { id: 'cells', type: 'table', content: { type: 'tableContent', rows: [
      { cells: [[{ type: 'link', href: url, content: text('Asset link') }], text('Keep B1'), text('Keep C1')] },
      { cells: [text('Selected A2'), text('Keep B2'), text('Keep C2')] },
      { cells: [text('Keep A3'), text('Keep B3'), text('Keep C3')] },
    ] } },
    { id: 'after-cells', type: 'paragraph', content: text('After the table.') },
  ] }))
  const repeatedNote = { ...note, id: crypto.randomUUID(), title: 'Repeated attachments', blocks: [
    { id: 'repeated', type: 'paragraph', content: Array.from({ length: 64 }, (_, index) => [{ type: 'link', href: repeatedUrl, content: text('Asset ' + index) }, ...text(' · ')]).flat() },
    { id: 'last', type: 'paragraph', content: text('Last paragraph.') },
  ] }
  const repeatedNotePath = join(root, 'Notes/repeated.rove.json'); await writeFile(repeatedNotePath, JSON.stringify(repeatedNote))
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, browser: BrowserContext | undefined, page!: Page, office: ReturnType<typeof spawn> | undefined
  const errors: string[] = [], consoleErrors: string[] = []; let officeLog = '', next = 0
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  const command = (command: string, args: Record<string, string> = {}) => new Promise((resolve, reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(new Error('Office command timed out: ' + command)) }, 30000)
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value) }, reject: error => { clearTimeout(timer); reject(error) } })
    office!.stdin!.write(JSON.stringify({ id, command, ...args }) + '\n')
  })
  const closeOffice = async () => {
    if (!office || office.exitCode !== null || office.signalCode !== null) return
    const child = office; office = undefined
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))
    child.stdin!.end(JSON.stringify({ id: ++next, command: 'close' }) + '\n')
    const timer = setTimeout(() => child.kill('SIGTERM'), 10000)
    try { await exited } finally { clearTimeout(timer) }
  }
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const settle = () => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const selectAll = async () => {
    await page.bringToFront(); await editor().locator('.bn-editor').focus(); await page.waitForTimeout(220)
    await page.keyboard.press('Control+Home'); await settle(); await page.keyboard.press('Control+Shift+End'); await settle()
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toContain('Last paragraph.')
  }
  const destination = async () => JSON.parse(await readFile(destinationPath, 'utf8')) as NoteDocument
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', entry => { if (entry.type() === 'error') consoleErrors.push(entry.text()) })
    await waitForNativeStartup(page)
  }
  // Hold the existing authorized handler at its transport boundary. The real
  // native implementation still performs every clipboard read/check/write.
  const pauseClipboard = () => app!.evaluate(({ ipcMain }) => {
    const name = 'rove:document:complete-clipboard'
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers
    const original = handlers.get(name)!
    if (!original) throw new Error('The original clipboard handler is unavailable.')
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const state = { arrived: false, release() { ipcMain.removeHandler(name); ipcMain.handle(name, original); release() } }
    Object.assign(globalThis, { outgoingClipboardGate: state })
    ipcMain.removeHandler(name); ipcMain.handle(name, async (...args) => { state.arrived = true; await gate; return original(...args) })
  })
  const clipboardWaiting = () => app!.evaluate(() => (globalThis as unknown as { outgoingClipboardGate: { arrived: boolean } }).outgoingClipboardGate.arrived)
  const releaseClipboard = () => app!.evaluate(() => (globalThis as unknown as { outgoingClipboardGate: { release(): void } }).outgoingClipboardGate.release())
  try {
    await launch(); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    await editor().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(note.title); await picker.getByRole('combobox').press('Enter')
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(note.title)
    await expect.poll(() => editor().locator('[data-content-type=image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await selectAll()
    await page.keyboard.press('Control+c')
    await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toContain('Portable mixed selection')
    await expect(editor().getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
    const clipboard = await app!.evaluate(async ({ clipboard }) => Promise.all((await clipboard.read()).filter(item => item.types.length).map(async item => ({ types: item.types, html: item.types.includes('text/html') ? await (await item.getType('text/html')).text() : '', plain: item.types.includes('text/plain') ? await (await item.getType('text/plain')).text() : '' }))))
    await writeFile(join(artifacts, 'copied-clipboard.json'), JSON.stringify(clipboard, null, 2)); await page.screenshot({ path: join(artifacts, 'source.png') })
    browser = await chromium.launchPersistentContext(join(root, '.chrome'), { executablePath: '/usr/bin/google-chrome', headless: false, args: ['--disable-gpu', '--ozone-platform=x11'], viewport: { width: 1000, height: 850 } })
    const external = browser.pages()[0]!
    await external.setContent('<!doctype html><html><head><title>Independent clipboard receiver</title></head><body><div id="receiver" contenteditable="true" style="font:18px/1.5 system-ui;max-width:800px;margin:32px"></div></body></html>')
    await external.bringToFront(); await external.locator('#receiver').click(); await external.keyboard.press('Control+v')
    await expect(external.locator('#receiver')).toContainText('Portable mixed selection')
    await writeFile(join(artifacts, 'browser-received.html'), await external.locator('#receiver').innerHTML()); await external.screenshot({ path: join(artifacts, 'browser-received.png') })
    office = spawn('/usr/bin/python3', [resolve('tests/fixtures/document-clipboard-office.py'), join(root, '.office')], { env: { ...process.env }, stdio: ['pipe', 'pipe', 'pipe'] })
    office.stderr!.on('data', chunk => { officeLog = (officeLog + chunk).slice(-24000) })
    const rejectPending = (error: Error) => { for (const request of pending.values()) request.reject(error); pending.clear() }
    office.on('error', rejectPending); office.on('exit', code => rejectPending(new Error('Office fixture exited: ' + code)))
    const lines = createInterface({ input: office.stdout! })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Office fixture startup timed out.\n' + officeLog)), 30000)
      office!.once('exit', code => { clearTimeout(timer); reject(new Error('Office fixture exited: ' + code)) })
      lines.on('line', line => { const value = JSON.parse(line); if (value.ready) { clearTimeout(timer); resolve() } else { const request = pending.get(value.id); pending.delete(value.id); if (value.error) request?.reject(new Error(value.error)); else request?.resolve(value.result) } })
    })
    const received = await command('writer-paste', { path: join(artifacts, 'writer-received.odt') }) as { text: string; graphics: { width: number; height: number }[]; tables: number }
    await writeFile(join(artifacts, 'writer-received.json'), JSON.stringify(received, null, 2))
    await expect.poll(() => external.locator('#receiver img').evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toEqual([160])
    const imageData = await external.locator('#receiver img').getAttribute('src')
    expect(Buffer.from(imageData!.split(',')[1]!, 'base64')).toEqual(picture)
    await expect(external.locator('#receiver strong')).toContainText(['bold words', 'Alpha'])
    await expect(external.locator('#receiver em')).toHaveText('italic words')
    await expect(external.locator('#receiver a')).toHaveAttribute('href', 'https://example.com/docs')
    await expect(external.locator('#receiver ul ul')).toContainText('Nested item')
    expect(received.text).toContain('Portable mixed selection'); expect(received.tables).toBe(1); expect(received.graphics.map(image => image.width)).toEqual([160])
    const odt = unzipSync(new Uint8Array(await readFile(join(artifacts, 'writer-received.odt'))))
    expect(Buffer.from(Object.entries(odt).find(([name]) => name.startsWith('Pictures/') && name.endsWith('.png'))![1])).toEqual(picture)
    expect(JSON.parse(await readFile(notePath, 'utf8'))).toEqual(note); expect(await readFile(join(root, assetPath))).toEqual(picture)

    await test.step('internal clipboard keeps managed resources, formatting and nested blocks', async () => {
      await page.bringToFront(); await editor().getByRole('button', { name: 'Switch document', exact: true }).click()
      const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill('Internal receiver'); await picker.getByRole('combobox').press('Enter')
      await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Internal receiver')
      await editor().locator('.bn-editor').click(); await page.keyboard.press('Control+v')
      await expect.poll(async () => (await destination()).blocks.some(block => block.type === 'image')).toBe(true)
      const blocks = (await destination()).blocks
      expect(blocks.find(block => block.type === 'image')?.props).toMatchObject({ url, alt: 'Green diagram', caption: 'Local image', previewWidth: 160 })
      expect(blocks.find(block => block.type === 'bulletListItem')?.children?.[0]?.content).toEqual(text('Nested item'))
      expect(JSON.stringify(blocks)).toContain('"bold":true'); expect(JSON.stringify(blocks)).toContain('"italic":true')
      expect(blocks.find(block => block.type === 'table')?.content).toBeTruthy()
      await writeFile(join(artifacts, 'internal-paste.json'), JSON.stringify(await destination(), null, 2))
    })
    const beforeCut = (await destination()).blocks
    await test.step('a cut waits for the clipboard and refuses to delete content edited in the meantime', async () => {
      await pauseClipboard(); await selectAll(); await page.keyboard.press('Control+x')
      await expect.poll(clipboardWaiting).toBe(true)
      await expect(editor().getByRole('status').filter({ hasText: 'Preparing clipboard' })).toBeVisible()
      expect((await destination()).blocks).toEqual(beforeCut)
      await page.keyboard.press('Control+End'); await settle(); await page.keyboard.insertText(' Kept while copying.')
      await expect.poll(async () => JSON.stringify((await destination()).blocks)).toContain('Kept while copying.')
      await releaseClipboard()
      await expect(editor().getByRole('alert').filter({ hasText: 'The document changed while copying.' })).toBeVisible()
      expect((await destination()).blocks.some(block => block.type === 'image')).toBe(true)
      await page.keyboard.press('Control+z'); await expect.poll(async () => (await destination()).blocks).toEqual(beforeCut)
    })
    await test.step('a newer real Chrome copy is not overwritten by an older completion', async () => {
      await pauseClipboard(); await selectAll(); await page.keyboard.press('Control+c')
      await expect.poll(clipboardWaiting).toBe(true)
      await external.setContent('<div contenteditable="true" id="new-copy">Newer independent clipboard</div>')
      await external.bringToFront(); await external.locator('#new-copy').click(); await external.keyboard.press('Control+a'); await external.keyboard.press('Control+c')
      await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toBe('Newer independent clipboard')
      await releaseClipboard(); await expect(editor().getByRole('status').filter({ hasText: 'Preparing clipboard' })).toHaveCount(0)
      expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe('Newer independent clipboard')
      expect((await destination()).blocks).toEqual(beforeCut)
    })
    await test.step('cut completes once and ordinary undo and redo restore the mixed selection', async () => {
      await selectAll(); await page.keyboard.press('Control+x')
      await expect(editor().getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
      await expect.poll(async () => (await destination()).blocks.some(block => block.type === 'image')).toBe(false)
      const cut = (await destination()).blocks
      await page.keyboard.press('Control+z'); await expect.poll(async () => (await destination()).blocks).toEqual(beforeCut)
      await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => (await destination()).blocks).toEqual(cut)
      await page.keyboard.press('Control+z'); await expect.poll(async () => (await destination()).blocks).toEqual(beforeCut)
    })
    await test.step('missing original image leaves a failed cut intact and allows retry', async () => {
      await rm(join(root, assetPath)); await selectAll(); await page.keyboard.press('Control+x')
      await expect(editor().getByRole('alert').filter({ hasText: 'Clipboard preparation failed.' })).toBeVisible()
      expect((await destination()).blocks).toEqual(beforeCut)
      await page.screenshot({ path: join(artifacts, 'failed-cut.png') })
      await writeFile(join(root, assetPath), picture); await selectAll(); await page.keyboard.press('Control+c')
      await expect(editor().getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
      await expect(editor().getByRole('alert').filter({ hasText: 'Clipboard preparation failed.' })).toHaveCount(0)
    })
    await test.step('module withdrawal cannot finish a pending cut against a stopped editor', async () => {
      await pauseClipboard(); await selectAll(); await page.keyboard.press('Control+x'); await expect.poll(clipboardWaiting).toBe(true)
      await selectModule(page, 'Text editor')
      await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
      await releaseClipboard(); await page.getByRole('button', { name: 'Enable', exact: true }).click()
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Internal receiver')
      expect((await destination()).blocks).toEqual(beforeCut)
      await selectAll(); await page.keyboard.press('Control+c'); await expect(editor().getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
    })
    await test.step('a rectangular cell cut preserves unselected cells and supports one undo', async () => {
      const open = async (title: string) => {
        await editor().getByRole('button', { name: 'Switch document', exact: true }).click()
        const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(title); await picker.getByRole('combobox').press('Enter')
        await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(title)
      }
      await open('Cell selection'); await editor().locator('.bn-editor').focus(); await page.waitForTimeout(220)
      const table = editor().locator('[data-id=cells] table'), cell = (row: number, col: number) => table.locator('tr').nth(row).locator('td, th').nth(col)
      await cell(0, 0).click({ position: { x: 4, y: 4 } }); await settle()
      await cell(1, 0).click({ position: { x: 4, y: 4 }, modifiers: ['Shift'] }); await settle()
      await expect(table.locator('.selectedCell')).toHaveCount(2)
      await page.keyboard.press('Control+x'); await expect(editor().getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
      await expect(cell(0, 0)).toHaveText(''); await expect(cell(1, 0)).toHaveText('')
      await expect(table.locator('tr')).toHaveCount(3)
      for (const [row, col] of [[0, 1], [0, 2], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]]) await expect(cell(row!, col!)).toHaveText('Keep ' + 'ABC'[col!] + (row! + 1))
      await expect.poll(async () => await readFile(cellsPath, 'utf8')).not.toContain('Asset link')
      await page.keyboard.press('Control+z'); await expect(cell(0, 0)).toHaveText('Asset link'); await expect(cell(1, 0)).toHaveText('Selected A2')
      await expect(cell(0, 0).locator('a')).toHaveAttribute('href', url)
      await expect.poll(async () => await readFile(cellsPath, 'utf8')).toContain('Asset link')
      await writeFile(join(artifacts, 'cell-cut-undo.json'), await readFile(cellsPath))
      await open('Repeated attachments'); await pauseClipboard()
      try {
        await selectAll(); await page.keyboard.press('Control+x')
        await expect(editor().getByRole('alert').filter({ hasText: 'Clipboard preparation failed.' })).toBeVisible()
        expect(await clipboardWaiting()).toBe(false)
        expect(JSON.parse(await readFile(repeatedNotePath, 'utf8'))).toEqual(repeatedNote)
      } finally { await releaseClipboard() }
      await open('Internal receiver')
    })
    await app!.close(); app = undefined
    const afterExit = await command('writer-open', { path: join(artifacts, 'writer-received.odt') }) as typeof received
    await writeFile(join(artifacts, 'writer-after-donor-exit.json'), JSON.stringify(afterExit, null, 2))
    expect(afterExit.graphics).toEqual(received.graphics); expect(afterExit.tables).toBe(1)
    const savedHtml = await readFile(join(artifacts, 'browser-received.html'), 'utf8')
    await external.setContent(savedHtml); await expect.poll(() => external.locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await external.screenshot({ path: join(artifacts, 'browser-after-donor-exit.png') })

    await test.step('saved internal content and localized feedback survive donor restart', async () => {
      const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(config))
      await launch(); await app!.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows().find(win => win.isVisible())!; win.setMinimumSize(480, 400); win.setSize(520, 850) })
      const translated = page.getByRole('region', { name: zh['Document editor'], exact: true })
      await expect(translated.getByRole('textbox', { name: zh['Document title'], exact: true })).toHaveValue('Internal receiver')
      await expect.poll(() => translated.locator('[data-content-type=image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
      expect((await destination()).blocks).toEqual(beforeCut)
      await translated.locator('.bn-editor').focus(); await page.waitForTimeout(220); await page.keyboard.press('Control+Home'); await settle(); await page.keyboard.press('Control+Shift+End'); await settle()
      await page.keyboard.press('Control+c'); await expect(translated.getByRole('status').filter({ hasText: zh['Copied to clipboard'] })).toBeVisible()
      expect((await translated.getByRole('status').filter({ hasText: zh['Copied to clipboard'] }).boundingBox())!.height).toBeLessThan(20)
      await page.screenshot({ path: join(artifacts, 'narrow-chinese-light-split.png') })
      await page.getByRole('button', { name: zh['Maximize pane'], exact: true }).last().click()
      await page.screenshot({ path: join(artifacts, 'narrow-chinese-light.png') })
      await translated.locator('.bn-editor').focus(); await page.waitForTimeout(220); await page.keyboard.press('Control+Home'); await settle(); await page.keyboard.press('Control+Shift+End'); await settle()
      await rm(join(root, assetPath)); await page.keyboard.press('Control+x')
      await expect(translated.getByRole('alert').filter({ hasText: zh['Clipboard preparation failed. Nothing was cut. Copy the selection again.'] })).toBeVisible()
      await page.screenshot({ path: join(artifacts, 'narrow-chinese-light-error.png') })
      expect((await destination()).blocks).toEqual(beforeCut); await writeFile(join(root, assetPath), picture)
    })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ status: 'passed', errors, consoleErrors, received, afterExit, originalImageSha256: digest }, null, 2))
  } catch (error) {
    if (page) await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, officeLog }, null, 2)); throw error
  } finally { await closeOffice(); await browser?.close(); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
