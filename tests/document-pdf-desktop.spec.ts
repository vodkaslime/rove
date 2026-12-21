import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json')), run = promisify(execFile)
const text = (value: string) => [{ type: 'text', text: value, styles: {} }]
const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'PDF reading copy',
  createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {},
  blocks: [{ id: 'intro', type: 'paragraph', content: text('Chinese text: 中文文档可以离线阅读。') }] })

interface Desktop { app: ElectronApplication; page: Page; root: string; settings: string; artifacts: string }
async function desktop(name: string, document: NoteDocument, assets: Record<string, Uint8Array>, action: (desktop: Desktop) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'rove-pdf-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-pdf-desktop', name)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(root, 'Notes/reading.rove.json'), JSON.stringify(document))
  for (const [path, bytes] of Object.entries(assets)) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), bytes) }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page | undefined, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Document editor', exact: true }).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(document.title)
    await action({ app, page, root, settings, artifacts })
    expect(errors).toEqual([])
    if (name === 'reading') {
      // The original app CSP blocks remote image pixels. This deliberately
      // retained remote reference must still export as a readable link. Keep
      // the exact expected denial visible in the evidence; it is not an embed test.
      const denied = "Loading the image 'https://pdf-fixture.invalid/chart.svg' violates the following Content Security Policy directive: \"img-src 'self' data: blob:\". The action has been blocked."
      expect(consoleErrors.length).toBeGreaterThan(0)
      expect(consoleErrors.every(message => message === denied)).toBe(true)
      await writeFile(join(artifacts, 'expected-remote-image-policy.json'), JSON.stringify(consoleErrors, null, 2))
    } else expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
}
async function exportDialog(page: Page) {
  const editor = page.getByRole('region', { name: 'Document editor', exact: true })
  await editor.getByLabel('Document actions', { exact: true }).click()
  await editor.locator('details[open]').getByRole('button', { name: 'Export document', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
  await dialog.getByLabel('Export format', { exact: true }).selectOption('pdf')
  return dialog
}
async function saveNextPdf(app: ElectronApplication, page: Page, path: string) {
  const native = await app.browserWindow(page)
  await native.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, path)
}
const printWindows = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(win => win.webContents.getURL().startsWith('rove-document-pdf:')).length)

test('PDF reading copies retain Chinese, images, tables and all pages with configurable paper and no document mutation', async () => {
  test.setTimeout(180000)
  const original = note(), picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#21b54b"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/diagram.svg'
  original.blocks.push(
    { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'diagram.svg', caption: 'A local green diagram', alt: 'Green rectangle', previewWidth: 160 } },
    { id: 'attachment', type: 'file', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'Attached diagram', caption: 'Original attachment reference' } },
    { id: 'recording', type: 'audio', props: { url: 'https://pdf-fixture.invalid/recording.wav', name: 'Voice recording', showPreview: false } },
    { id: 'video', type: 'video', props: { url: 'https://pdf-fixture.invalid/demo.webm', name: 'Demo video', showPreview: false } },
    { id: 'remote', type: 'image', props: { url: 'https://pdf-fixture.invalid/chart.svg', name: 'Remote chart', previewWidth: 20 } },
    { id: 'custom', type: 'test-measurement', props: { count: 42 }, content: text('Preserved custom reading text') },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: Array.from({ length: 45 }, (_, i) => ({ cells: [text('Row ' + i), text('Measured value ' + i)] })) } },
    { id: 'code', type: 'codeBlock', props: { language: 'text' }, content: text('Long-code-start-' + 'abcdefghij_'.repeat(35) + '-Long-code-end') },
    ...Array.from({ length: 30 }, (_, i) => ({ id: 'paragraph-' + i, type: 'paragraph', content: text('Passage ' + i + '. ' + 'Every paragraph must remain readable in the exported document. '.repeat(4)) })),
    { id: 'last', type: 'paragraph', content: text('END-OF-DOCUMENT 中文结尾。') },
  )
  await desktop('reading', original, { [asset]: picture }, async ({ app, page, root, settings, artifacts }) => {
    const source = await readFile(join(root, 'Notes/reading.rove.json'))
    for (const landscape of [false, true]) {
      const dialog = await exportDialog(page), file = join(artifacts, landscape ? 'letter-landscape.pdf' : 'a4-portrait.pdf')
      await expect(dialog).toContainText('Audio, video and file attachments appear as text references')
      await expect(dialog).toContainText('Custom blocks become readable text')
      await expect(dialog).toContainText('Remote media appears as links')
      await dialog.getByLabel('Paper size', { exact: true }).selectOption(landscape ? 'Letter' : 'A4')
      await dialog.getByLabel('Orientation', { exact: true }).selectOption(landscape ? 'landscape' : 'portrait')
      await dialog.getByLabel('Page margins', { exact: true }).selectOption(landscape ? 'narrow' : 'standard')
      await dialog.getByLabel('Page numbers', { exact: true }).setChecked(!landscape)
      if (!landscape) await page.screenshot({ path: join(artifacts, '01-pdf-dark.png') })
      await saveNextPdf(app, page, file); await dialog.getByRole('button', { name: 'Export PDF', exact: true }).click()
      await expect(dialog.getByRole('status')).toContainText('PDF is ready', { timeout: 60000 })
      await expect.poll(async () => { try { return (await readFile(file)).subarray(0, 5).toString() } catch { return '' } }).toBe('%PDF-')
      const info = (await run('pdfinfo', [file])).stdout, content = (await run('pdftotext', ['-layout', file, '-'])).stdout
      await writeFile(file + '.txt', content); await writeFile(file + '.info.txt', info)
      const dimensions = info.match(/Page size:\s+([\d.]+) x ([\d.]+)/)!, pages = Number(info.match(/Pages:\s+(\d+)/)![1])
      // Chromium rounds named paper sizes to device units; allow less than 0.36 mm.
      expect(Math.abs(Number(dimensions[1]) - (landscape ? 792 : 595.28))).toBeLessThan(1)
      expect(Math.abs(Number(dimensions[2]) - (landscape ? 612 : 841.89))).toBeLessThan(1)
      expect(pages).toBeGreaterThan(2); expect(info).toMatch(/Tagged:\s+yes/)
      expect(content).toContain('中文文档可以离线阅读'); expect(content).toContain('中文结尾'); expect(content).toContain('END-OF-DOCUMENT')
      expect(content).toContain('Attached diagram'); expect(content).toContain('Preserved custom reading text')
      expect(content).toContain('Voice recording'); expect(content).toContain('Demo video'); expect(content).toContain('Remote chart')
      expect(content).toContain('https://pdf-fixture.invalid/chart.svg')
      expect(content).toContain('Long-code-start-'); expect(content).toContain('-Long-code-end')
      for (let i = 0; i < 45; i++) expect(content).toContain('Measured value ' + i)
      for (let i = 0; i < 30; i++) expect(content).toContain('Passage ' + i + '.')
      if (!landscape) {
        for (let i = 1; i <= pages; i++) expect(content).toMatch(new RegExp('\\b' + i + '\\s*/\\s*' + pages + '\\b'))
        const prefix = join(artifacts, '02-first-page')
        await run('pdftoppm', ['-f', '1', '-singlefile', '-scale-to', '1000', file, prefix])
        const ppm = await readFile(prefix + '.ppm'), start = ppm.indexOf(Buffer.from('\n255\n')) + 5
        expect(start).toBeGreaterThan(4)
        let green = 0
        for (let p = start; p + 2 < ppm.length; p += 3) if (ppm[p]! < 60 && ppm[p + 1]! > 150 && ppm[p + 2]! < 100) green++
        expect(green).toBeGreaterThan(1000)
        await run('pdftoppm', ['-f', '1', '-singlefile', '-scale-to', '1200', '-png', file, prefix])
      } else expect(content).not.toMatch(/\b\d+\s*\/\s*\d+\b/)
      expect(await readFile(join(root, 'Notes/reading.rove.json'))).toEqual(source)
      await expect.poll(() => printWindows(app)).toBe(0)
      await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    }
    // Hold the actual local image's byte read before native printing starts.
    // Cancel must return without waiting for it or starting a print window.
    await page.evaluate(() => {
      const scope = window as typeof window & { pdfAssetWaiting?: boolean; releasePdfAsset?: () => void }, original = Blob.prototype.arrayBuffer
      scope.pdfAssetWaiting = false
      Blob.prototype.arrayBuffer = function() {
        if (!scope.pdfAssetWaiting && this.type === 'image/svg+xml') {
          scope.pdfAssetWaiting = true
          return new Promise<ArrayBuffer>(resolve => { scope.releasePdfAsset = () => { Blob.prototype.arrayBuffer = original; resolve(original.call(this)); delete scope.releasePdfAsset } })
        }
        return original.call(this)
      }
      scope.releasePdfAsset = () => { Blob.prototype.arrayBuffer = original; delete scope.releasePdfAsset }
    })
    try {
      const preparing = await exportDialog(page); await preparing.getByRole('button', { name: 'Export PDF', exact: true }).click()
      await expect.poll(() => page.evaluate(() => (window as typeof window & { pdfAssetWaiting?: boolean }).pdfAssetWaiting)).toBe(true)
      await preparing.getByRole('button', { name: 'Cancel export', exact: true }).click()
      await expect(preparing.getByRole('alert')).toContainText('PDF export was cancelled', { timeout: 2000 })
      expect(await printWindows(app)).toBe(0)
      await preparing.getByRole('button', { name: 'Close document panel', exact: true }).click()
    } finally { await page.evaluate(() => (window as typeof window & { releasePdfAsset?: () => void }).releasePdfAsset?.()) }
    await writeFile(join(root, asset), Buffer.alloc(picture.length, 65))
    const failed = await exportDialog(page); await failed.getByRole('button', { name: 'Export PDF', exact: true }).click()
    await expect(failed.getByRole('alert')).toContainText('local attachment has changed')
    await expect.poll(() => printWindows(app)).toBe(0)
    await failed.getByRole('button', { name: 'Close document panel', exact: true }).click(); await writeFile(join(root, asset), picture)
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app.browserWindow(page).then(win => win.evaluate(window => window.setSize(980, 760)))
    const editor = page.getByRole('region', { name: '文档编辑器', exact: true }); await editor.getByLabel('文档操作', { exact: true }).click()
    await editor.locator('details[open]').getByRole('button', { name: '导出文档', exact: true }).click()
    const translated = page.getByRole('dialog', { name: '导出文档', exact: true }); await translated.getByLabel('导出格式', { exact: true }).selectOption('pdf')
    await expect(translated.getByLabel('纸张大小', { exact: true })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '03-pdf-chinese-light.png') })
    await translated.getByRole('button', { name: '关闭文档面板', exact: true }).click()
  })
})

type PrintProbe = { entered: number; release?: () => void }
async function holdPrinting(app: ElectronApplication) {
  await app.evaluate(({ app }) => {
    const probe: PrintProbe = { entered: 0 }; (globalThis as typeof globalThis & { pdfProbe?: PrintProbe }).pdfProbe = probe
    app.once('web-contents-created', (_event, contents) => {
      const original = contents.printToPDF.bind(contents)
      contents.printToPDF = async options => { probe.entered++; await new Promise<void>(resolve => { probe.release = resolve }); return contents.isDestroyed() ? Buffer.alloc(0) : original(options) }
    })
  })
}
async function printingEntered(app: ElectronApplication) {
  await expect.poll(() => app.evaluate(() => (globalThis as typeof globalThis & { pdfProbe?: PrintProbe }).pdfProbe?.entered)).toBe(1)
}
async function releasePrinting(app: ElectronApplication) {
  await app.evaluate(() => { const scope = globalThis as typeof globalThis & { pdfProbe?: PrintProbe }; scope.pdfProbe?.release?.(); delete scope.pdfProbe })
}

test('PDF cancellation releases native windows, module stop cancels export and the print renderer cannot execute document code or fetch resources', async () => {
  test.setTimeout(180000)
  await desktop('lifecycle', note(), {}, async ({ app, page, root, artifacts }) => {
    await holdPrinting(app)
    const cancelled = await exportDialog(page); await cancelled.getByRole('button', { name: 'Export PDF', exact: true }).click()
    await printingEntered(app); expect(await printWindows(app)).toBe(1)
    await page.evaluate(() => window.rove.documents.cancelPdf(crypto.randomUUID()))
    expect(await printWindows(app)).toBe(1)
    expect((await page.evaluate(() => window.rove.documents.pdf({ id: crypto.randomUUID(), html: '<p>Another export</p>', pageSize: 'A4', landscape: false, margin: 'standard', pageNumbers: false }))).error).toBe('Wait for the current PDF export to finish.')
    await cancelled.getByRole('button', { name: 'Cancel export', exact: true }).click()
    await expect(cancelled.getByRole('alert')).toContainText('PDF export was cancelled')
    await expect.poll(() => printWindows(app)).toBe(0); await releasePrinting(app)
    const retry = join(artifacts, 'retry.pdf'); await saveNextPdf(app, page, retry)
    await cancelled.getByRole('button', { name: 'Export PDF', exact: true }).click()
    await expect(cancelled.getByRole('status')).toContainText('PDF is ready')
    await expect.poll(async () => { try { return (await readFile(retry)).length } catch { return 0 } }).toBeGreaterThan(100)
    await cancelled.getByRole('button', { name: 'Close document panel', exact: true }).click()

    await holdPrinting(app)
    const stopped = await exportDialog(page); await stopped.getByRole('button', { name: 'Export PDF', exact: true }).click(); await printingEntered(app)
    const moduleName = await page.evaluate(async () => (await window.rove.state()).modules.find(module => module.packageName === '@rove/editor' && module.status === 'active')?.name)
    expect(moduleName).toBeTruthy(); await page.evaluate(name => window.rove.modules.stop(name!), moduleName)
    await expect.poll(() => printWindows(app)).toBe(0); await releasePrinting(app)

    let requests = 0
    const server = createServer((_request, response) => { requests++; response.end('Not available to the print renderer') })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address(); if (!address || typeof address === 'string') throw new Error('Missing test server address')
      const origin = 'http://127.0.0.1:' + address.port, local = join(root, 'private.html')
      await writeFile(local, '<h1>LOCAL-FILE-MUST-NOT-APPEAR</h1>')
      const request = { id: crypto.randomUUID(), pageSize: 'A4' as const, landscape: false, margin: 'standard' as const, pageNumbers: false,
        html: '<html><head><style>@import url("' + origin + '/style");body{background-image:url("' + origin + '/image")}</style></head><body><p>STATIC-CONTENT</p><script>document.body.textContent="SCRIPT-EXECUTED";fetch("' + origin + '/script")</script><iframe src="' + origin + '/frame"></iframe><iframe src="file://' + local + '"></iframe></body></html>' }
      await app.evaluate(({ app }) => { app.once('web-contents-created', (_event, contents) => {
        const original = contents.printToPDF.bind(contents)
        contents.printToPDF = async options => {
          ;(globalThis as typeof globalThis & { pdfIsolation?: unknown }).pdfIsolation = await contents.executeJavaScript('({ app: "rove" in window, node: typeof require })')
          return original(options)
        }
      }) })
      const result = await page.evaluate(request => window.rove.documents.pdf(request), request)
      expect(result.error).toBeUndefined(); const file = join(artifacts, 'isolated.pdf'); await writeFile(file, new Uint8Array(result.data!))
      const content = (await run('pdftotext', [file, '-'])).stdout
      expect(content).toContain('STATIC-CONTENT'); expect(content).not.toContain('SCRIPT-EXECUTED'); expect(content).not.toContain('LOCAL-FILE-MUST-NOT-APPEAR')
      expect(await app.evaluate(() => (globalThis as typeof globalThis & { pdfIsolation?: unknown }).pdfIsolation)).toEqual({ app: false, node: 'undefined' })
      expect(requests).toBe(0); await expect.poll(() => printWindows(app)).toBe(0)
      expect((await page.evaluate(request => window.rove.documents.pdf(request), { ...request, pageSize: 'Invalid' } as never)).error).toBe('Invalid PDF export options.')
      expect((await page.evaluate(request => window.rove.documents.pdf(request), { ...request, id: '-'.repeat(36) })).error).toBe('Invalid PDF export options.')
      expect((await page.evaluate(request => window.rove.documents.pdf(request), { ...request, id: crypto.randomUUID(), html: '<img src="data:image/png;base64,AA==">' })).error).toBe('An image could not be included in the PDF. Repair the image and try again.')
      expect(await printWindows(app)).toBe(0)
      // Owner navigation must release a job even when its renderer can no longer cancel it.
      await holdPrinting(app)
      await page.evaluate(request => { void window.rove.documents.pdf(request) }, { ...request, id: crypto.randomUUID() })
      await printingEntered(app); await page.reload(); await expect.poll(() => printWindows(app)).toBe(0); await releasePrinting(app)
      await waitForNativeStartup(page)
    } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
  })
})
