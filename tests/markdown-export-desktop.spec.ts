import { en } from '../packages/runtime/src/i18n/en.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, cp, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { documentAssetUrls, readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { markdownPackageSource } from '../packages/editor/src/shared/markdown-export.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json')), run = promisify(execFile)
declare global { interface Window { markdownExportProbe?: { entered: boolean; release(): void } } }
test('Markdown exports exact local files, independent mixed-content HTML and PDF without saving a manual draft', async () => {
  test.setTimeout(300000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-markdown-export-')), artifacts = resolve('.artifacts/markdown-export-desktop')
  let root = join(temporary, 'source'), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const put = async (path: string, bytes: string | Uint8Array) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), bytes) }
  await mkdir(artifacts, { recursive: true }); await put('.profile/settings.json', JSON.stringify({ locale: { preference: 'en' } }))
  const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#21b54b"/></svg>')
  const audio = Buffer.alloc(44 + 16000); audio.write('RIFF'); audio.writeUInt32LE(audio.length - 8, 4); audio.write('WAVEfmt ', 8); audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22); audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28); audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34); audio.write('data', 36); audio.writeUInt32LE(16000, 40)
  const assets: Record<string, Buffer> = { 'media/图 one.svg': picture, 'media/tone.wav': audio, 'files/report.pdf': Buffer.from(pdfFixture()), 'files/data.txt': Buffer.from('Original attachment\r\n中文\n') }
  for (const [path, bytes] of Object.entries(assets)) await put(path, bytes)
  const native = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native passage', createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'passage', type: 'paragraph', content: [{ type: 'text', text: 'Embedded native passage.', styles: { bold: true } }] }] }
  await put('Notes/native.rove.json', JSON.stringify(native)); await put('docs/embedded.md', '# Embedded heading\n\nEmbedded Markdown passage.\n')
  const original = '\ufeff---\r\ntags: [portable]\nkeep: "original"\r\n---\n# Portable writing\r\n\n中文说明。 Before **bold words** after.\n\n![Reference picture][pic]\n\n[pic]: ../media/图%20one.svg "Local picture"\n\n![[../media/图 one.svg|160]]\n\n![](../media/tone.wav)\n\n![](../media/clip.webm)\n\n[Original data](../files/data.txt) and [PDF attachment](../files/report.pdf).\n\n| Name | Value |\n| --- | --- |\n| Local | 42 |\n\nInline $x^2$ formula.\n\n$$\na^2+b^2=c^2\n$$\n\n~~~mermaid\nflowchart LR\n  A[Source] --> B[Portable]\n~~~\n\n![[embedded.md]]\n\n![](rove-note:' + native.id + ')\n\n<div data-test="raw">Raw HTML retained as code.</div>\n\nEND-OF-DOCUMENT\n'
  await put('docs/writing.md', original)
  await mkdir(join(root, '.rove/modules'), { recursive: true }); await cp(resolve('examples/modules/writing-tools'), join(root, '.rove/modules/writing-tools'), { recursive: true })
  let app: ElectronApplication | undefined, page!: Page, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = [], outputs: Record<string, Record<string, Uint8Array>> = {}
  const shell = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const action = async (name: string) => { await shell().getByLabel('Editor actions', { exact: true }).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const launch = async (fresh: boolean) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + profile, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) }); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (fresh) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!(await shell().isVisible())) {
      const document = page.getByRole('region', { name: 'Document editor', exact: true }); await document.getByLabel('Document actions', { exact: true }).click()
      await document.getByRole('button', { name: 'Open source editor', exact: true }).click()
    }
    await expect(shell()).toBeVisible()
  }
  const open = async (format = 'markdown') => {
    await action('Export document'); const dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
    await expect(dialog.getByLabel('Export format', { exact: true })).toBeEnabled()
    if (format !== 'markdown') await dialog.getByLabel('Export format', { exact: true }).selectOption(format)
    await expect(dialog.getByRole('button', { name: format === 'pdf' ? 'Export PDF' : 'Download package', exact: true })).toBeEnabled()
    return dialog
  }
  const close = async (dialog: Locator) => { await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click(); await expect(dialog).toHaveCount(0) }
  const download = async (dialog: Locator, format: string, name = format) => {
    const file = join(artifacts, name + (format === 'pdf' ? '.pdf' : '.zip'))
    await rm(file, { force: true })
    const window = await app!.browserWindow(page)
    await window.evaluate((win, file) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(file)) }, file)
    await dialog.getByRole('button', { name: format === 'pdf' ? 'Export PDF' : 'Download package', exact: true }).click()
    await expect(dialog.getByRole('status').filter({ hasText: format === 'pdf' ? 'PDF is ready' : 'package is ready' })).toBeVisible({ timeout: 30000 })
    await expect.poll(async () => { try { return (await readFile(file)).length } catch { return 0 } }).toBeGreaterThan(100)
    return file
  }
  try {
    await launch(true)
    const video = Buffer.from(await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 96; canvas.height = 64
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks: BlobPart[] = []
      const stopped = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); const timer = setInterval(() => { context.fillStyle = '#ee1111'; context.fillRect(0, 0, 96, 64) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1400)); clearInterval(timer); recorder.stop()
      const result = await stopped; stream.getTracks().forEach(track => track.stop()); return [...new Uint8Array(await result.arrayBuffer())]
    }))
    assets['media/clip.webm'] = video; await put('media/clip.webm', video)
    await chmod(join(root, 'docs/writing.md'), 0o444)
    await openSourceFile(page, 'docs/writing.md'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const originalDialog = await open(), originalPackage = readDocumentArchive(new Uint8Array(await readFile(await download(originalDialog, 'markdown', 'original'))))
    expect(Buffer.from(originalPackage['files/docs/writing.md']!)).toEqual(Buffer.from(original)); await close(originalDialog)
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const prefs = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await prefs.getByLabel('Automatically save workspace files', { exact: true }).uncheck(); await prefs.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs).toContainText('Editor preferences applied.'); await prefs.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await text().press('Control+End'); await page.keyboard.insertText('Manual draft retained.')
    const draft = original + 'Manual draft retained.'
    for (const format of ['markdown', 'html']) {
      const dialog = await open(format)
      if (format === 'html') {
        const preview = dialog.getByRole('region', { name: 'Export preview', exact: true })
        await expect(preview.getByRole('heading', { name: 'Portable writing', exact: true })).toHaveCount(1)
        await expect(preview).toContainText('Embedded Markdown passage.'); await expect(preview).toContainText('Embedded native passage.')
        await expect(preview.locator('img')).toHaveCount(2)
        await expect.poll(() => preview.locator('img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
        await expect(preview.locator('table')).toContainText('42'); await expect(preview.locator('.katex').first()).toBeVisible()
        await page.screenshot({ path: join(artifacts, '01-html-preview-dark.png') })
      }
      const file = await download(dialog, format); outputs[format] = readDocumentArchive(new Uint8Array(await readFile(file)))
      expect(markdownPackageSource(outputs[format]!)).toBe('files/docs/writing.md')
      expect(Buffer.from(outputs[format]!['files/docs/writing.md']!)).toEqual(Buffer.from(draft))
      for (const [path, bytes] of Object.entries(assets)) expect(Buffer.from(outputs[format]!['files/' + path]!)).toEqual(bytes)
      expect(await readFile(join(root, 'docs/writing.md'), 'utf8')).toBe(original)
      await close(dialog)
    }
    const html = Buffer.from(outputs.html!['document.html']!).toString()
    expect(html).toContain('Manual draft retained.'); expect(html).not.toContain('rove-file:'); expect(html).not.toContain('blob:')
    const extracted = join(temporary, 'outside-rove')
    for (const [path, bytes] of Object.entries(outputs.html!)) { await mkdir(dirname(join(extracted, path)), { recursive: true }); await writeFile(join(extracted, path), bytes) }
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 1100, height: 900, show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(extracted, 'document.html'))
    const consumer = await opened
    expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await expect(consumer.getByRole('heading', { name: 'Portable writing', exact: true })).toHaveCount(1)
    await expect(consumer.locator('body')).toContainText('Embedded native passage.')
    await expect.poll(() => consumer.locator('img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await expect(consumer.locator('table')).toContainText('42'); await expect(consumer.locator('[data-rove-technical="mermaid"] svg')).toBeVisible()
    await expect(consumer.getByRole('link', { name: 'Original data', exact: true })).toHaveAttribute('href', 'files/files/data.txt')
    await expect(consumer.getByRole('link', { name: 'PDF attachment', exact: true })).toHaveAttribute('href', 'files/files/report.pdf')
    for (const kind of ['audio', 'video']) {
      const media = consumer.locator(kind)
      await expect(media).toBeVisible(); await expect(media).toHaveJSProperty('controls', true)
      expect((await media.boundingBox())!.height).toBeGreaterThan(30)
      if (kind === 'video') expect((await media.boundingBox())!.width).toBeGreaterThanOrEqual(320)
      await expect.poll(() => media.evaluate(node => (node as HTMLMediaElement).readyState)).toBeGreaterThanOrEqual(2)
      await media.evaluate(node => { (node as HTMLMediaElement).muted = true })
      await media.scrollIntoViewIfNeeded()
      await media.hover()
      await consumer.screenshot({ path: join(artifacts, 'playback-' + kind + '.png') })
      const size = (await media.boundingBox())!
      // Chromium places the video play button above its bottom seek bar.
      await media.click({ position: { x: 28, y: kind === 'audio' ? size.height / 2 : size.height - 52 } })
      await expect.poll(() => media.evaluate(node => (node as HTMLMediaElement).currentTime), { message: kind + ' plays from its visible native control' }).toBeGreaterThan(0.1)
      await media.evaluate(node => (node as HTMLMediaElement).pause())
    }
    await consumer.screenshot({ path: join(artifacts, '02-independent-html.png'), fullPage: true })
    await consumer.close(); await app!.browserWindow(page).then(window => window.evaluate(win => win.focus()))
    const pdfDialog = await open('pdf')
    await expect(pdfDialog.getByRole('region', { name: 'Export preview', exact: true }).locator('audio, video')).toHaveCount(0)
    await expect(pdfDialog).toContainText('Audio, video and file attachments are not embedded.')
    const pdf = await download(pdfDialog, 'pdf')
    const content = (await run('pdftotext', ['-layout', pdf, '-'])).stdout
    for (const value of ['中文说明', 'Embedded Markdown passage.', 'Embedded native passage.', 'END-OF-DOCUMENT', 'Manual draft retained.']) expect(content).toContain(value)
    await writeFile(join(artifacts, 'pdf.txt'), content)
    await run('pdftoppm', ['-f', '1', '-singlefile', '-scale-to', '1000', pdf, join(artifacts, 'pdf-page')])
    const ppm = await readFile(join(artifacts, 'pdf-page.ppm')), start = ppm.indexOf(Buffer.from('\n255\n')) + 5
    let green = 0
    for (let i = start; i + 2 < ppm.length; i += 3) if (ppm[i]! < 60 && ppm[i + 1]! > 150 && ppm[i + 2]! < 100) green++
    expect(green).toBeGreaterThan(1000)
    await run('pdftoppm', ['-f', '1', '-singlefile', '-scale-to', '1200', '-png', pdf, join(artifacts, '03-pdf-page')])
    await close(pdfDialog); expect(await readFile(join(root, 'docs/writing.md'), 'utf8')).toBe(original)
    await text().press('Control+z'); await expect(text()).not.toContainText('Manual draft retained.')
    expect(await readFile(join(root, 'docs/writing.md'), 'utf8')).toBe(original)
    let dialog = await open('html')
    await put('docs/embedded.md', '# Embedded heading\n\nOutside change after preview.\n')
    await dialog.getByRole('button', { name: 'Download package', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('export sources changed')
    await close(dialog); await put('docs/embedded.md', '# Embedded heading\n\nEmbedded Markdown passage.\n')
    dialog = await open()
    await put('files/data.txt', 'Changed attachment')
    await dialog.getByRole('button', { name: 'Download package', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('export sources changed')
    await close(dialog); await put('files/data.txt', assets['files/data.txt']!)
    await rm(join(root, 'files/data.txt')); await action('Export document')
    dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
    await expect(dialog.getByRole('alert')).toBeVisible(); await expect(dialog.getByRole('button', { name: 'Download package', exact: true })).toBeDisabled()
    await put('files/data.txt', assets['files/data.txt']!); await dialog.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Download package', exact: true })).toBeEnabled(); await close(dialog)

    dialog = await open(); await chmod(join(root, 'docs/writing.md'), 0o644); await put('docs/writing.md', original + 'External source edit.\n')
    await expect(dialog.getByRole('alert')).toContainText('export sources changed'); await expect(dialog.getByRole('button', { name: 'Download package', exact: true })).toBeDisabled()
    await close(dialog); await put('docs/writing.md', original); await expect(text()).not.toContainText('External source edit.')
    const hold = () => page.evaluate(() => {
      const original = Blob.prototype.arrayBuffer, probe: NonNullable<Window['markdownExportProbe']> = { entered: false, release() {} }
      window.markdownExportProbe = probe
      Blob.prototype.arrayBuffer = function() {
        if (!probe.entered && this.type === 'image/svg+xml') {
          probe.entered = true
          return new Promise<ArrayBuffer>(resolve => { probe.release = () => { Blob.prototype.arrayBuffer = original; resolve(original.call(this)) } })
        }
        return original.call(this)
      }
      probe.release = () => { Blob.prototype.arrayBuffer = original }
    })
    try {
      await hold(); await action('Export document'); dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
      await expect.poll(() => page.evaluate(() => window.markdownExportProbe!.entered)).toBe(true)
      await dialog.getByRole('button', { name: 'Cancel export', exact: true }).click()
      await expect(dialog.getByRole('alert')).toContainText('export was cancelled', { timeout: 2000 })
      await page.evaluate(() => window.markdownExportProbe!.release()); await dialog.getByRole('button', { name: 'Retry', exact: true }).click()
      await expect(dialog.getByRole('button', { name: 'Download package', exact: true })).toBeEnabled(); await close(dialog)
      await hold(); await action('Export document'); await expect.poll(() => page.evaluate(() => window.markdownExportProbe!.entered)).toBe(true)
      const module = (await page.evaluate(() => window.rove.state())).modules.find(module => module.packageName === '@rove/editor' && module.status === 'active')!
      await page.evaluate(name => window.rove.modules.stop(name), module.name); await expect(page.getByRole('dialog', { name: 'Export document', exact: true })).toHaveCount(0)
      await page.evaluate(() => window.markdownExportProbe!.release())
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    } finally { await page.evaluate(() => { window.markdownExportProbe?.release(); delete window.markdownExportProbe }) }
    await selectModule(page, 'writing-tools'); await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    dialog = await open(); await dialog.getByLabel('Export format', { exact: true }).selectOption('extension:writing-tools.text')
    await dialog.getByRole('button', { name: 'Preview export', exact: true }).click()
    const extension = page.getByRole('dialog', { name: 'Document extensions', exact: true })
    await expect(extension).toContainText('END-OF-DOCUMENT'); await expect(extension.getByRole('button', { name: 'Download export', exact: true })).toBeEnabled()
    await close(extension); await close(dialog)

    const savedSettings = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...savedSettings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    const translatedShell = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await translatedShell.getByLabel(zh['Editor actions'], { exact: true }).click(); await translatedShell.getByRole('button', { name: zh['Export document'], exact: true }).click()
    const translated = page.getByRole('dialog', { name: zh['Export document'], exact: true })
    await expect(translated.getByLabel(zh['Export format'], { exact: true })).toBeEnabled(); await translated.getByLabel(zh['Export format'], { exact: true }).selectOption('pdf')
    await expect(translated.getByRole('button', { name: zh['Export PDF'], exact: true })).toBeEnabled()
    await expect.poll(() => translated.evaluate(node => { const r = node.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && node.scrollWidth <= node.clientWidth + 1 })).toBe(true)
    await page.screenshot({ path: join(artifacts, '04-chinese-light-narrow.png') }); await translated.getByRole('button', { name: zh['Close document panel'], exact: true }).click()
    await writeFile(settings, JSON.stringify(savedSettings)); await app!.browserWindow(page).then(window => window.evaluate(win => win.setSize(1440, 900))); await expect(shell()).toBeVisible()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    dialog = await open(); await close(dialog)
    await app!.close(); app = undefined; await launch(false); dialog = await open(); await close(dialog)
    expect(await readFile(join(root, 'docs/writing.md'), 'utf8')).toBe(original)
    await app!.close(); app = undefined

    root = join(temporary, 'destination'); profile = join(root, '.profile'); settings = join(profile, 'settings.json')
    await put('.profile/settings.json', JSON.stringify({ locale: { preference: 'en' } }))
    for (const [path, bytes] of Object.entries(outputs.markdown!)) if (path.startsWith('files/')) await put(path.slice('files/'.length), bytes)
    await launch(true); await openSourceFile(page, 'docs/writing.md')
    expect(await readFile(join(root, 'docs/writing.md'), 'utf8')).toBe(draft)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await text().press('Control+End')
    await expect(text()).toContainText('Manual draft retained.')
    await text().press('Control+Home'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect.poll(() => shell().locator('.rove-markdown-image img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    for (const [path, bytes] of Object.entries(assets)) expect(await readFile(join(root, path))).toEqual(bytes)
    await action('Import document')
    const imported = page.getByRole('dialog', { name: 'Import document', exact: true })
    await imported.getByLabel('Document and attachments', { exact: true }).setInputFiles(join(artifacts, 'html.zip'))
    await imported.getByLabel(en['Import as'], { exact: true }).selectOption('document')
    await expect(imported.getByRole('button', { name: 'Import as new document', exact: true })).toBeEnabled()
    await imported.getByRole('button', { name: 'Import as new document', exact: true }).click(); await expect(imported).toHaveCount(0)
    const documents = (await readdir(join(root, 'Notes'))).filter(path => path.endsWith('.rove.json'))
    const importedDocument = JSON.parse(await readFile(join(root, 'Notes', documents[0]!), 'utf8'))
    expect(JSON.stringify(importedDocument)).toContain('Manual draft retained.')
    expect(importedDocument.tags).toEqual(['portable']); expect(importedDocument.properties.keep).toBe('original')
    expect(importedDocument.blocks.filter((block: { type: string }) => block.type === 'image')).toHaveLength(2)
    expect(importedDocument.blocks.filter((block: { type: string }) => block.type === 'audio')).toHaveLength(1)
    expect(importedDocument.blocks.filter((block: { type: string }) => block.type === 'video')).toHaveLength(1)
    expect(JSON.stringify(importedDocument)).toContain('![[embedded.md]]')
    const importedAssets = documentAssetUrls(importedDocument)
    expect(importedAssets).toHaveLength(5)
    for (const url of importedAssets) {
      const asset = documentAsset(url)!, expected = Object.entries(assets).find(([path]) => path.endsWith('/' + asset.name))![1]
      expect(await readFile(join(root, asset.path))).toEqual(expected)
    }
    const nativeEditor = page.getByRole('region', { name: 'Document editor', exact: true })
    await expect.poll(() => nativeEditor.locator('.bn-editor img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    for (const kind of ['audio', 'video']) {
      const media = nativeEditor.locator(kind); await media.scrollIntoViewIfNeeded()
      await expect.poll(() => media.evaluate(node => (node as HTMLMediaElement).readyState)).toBeGreaterThanOrEqual(2)
      await media.evaluate(async node => { const media = node as HTMLMediaElement; media.muted = true; await media.play() })
      await expect.poll(() => media.evaluate(node => (node as HTMLMediaElement).currentTime)).toBeGreaterThan(0.1)
      await media.evaluate(node => (node as HTMLMediaElement).pause())
    }
    await nativeEditor.getByRole('link', { name: 'PDF attachment', exact: true }).click()
    await expect(page.locator('[data-pdf-preview] canvas')).toHaveCount(2)
    await page.getByRole('button', { name: 'Files', exact: true }).click()
    await nativeEditor.getByLabel('Document actions', { exact: true }).click(); await nativeEditor.getByRole('button', { name: 'Export document', exact: true }).click()
    const reexport = page.getByRole('dialog', { name: 'Export document', exact: true })
    await reexport.getByLabel('Export format', { exact: true }).selectOption('html')
    const nativePackage = readDocumentArchive(new Uint8Array(await readFile(await download(reexport, 'html', 'native-roundtrip'))))
    const nativeManifest = JSON.parse(Buffer.from(nativePackage['manifest.json']!).toString())
    expect(nativeManifest.assets).toHaveLength(5)
    expect(Buffer.from(nativePackage['document.html']!).toString()).toContain('Original data</a>')
    await close(reexport); await page.screenshot({ path: join(artifacts, '05-reimported-document.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ sourcePreserved: true, assets: Object.keys(assets), formats: ['markdown', 'html', 'pdf'], independentHtml: true, extractedMarkdown: true, importedPackage: true, pdfGreenPixels: green, errors, consoleErrors }, null, 2))
  } catch (error) {
    const stamp = String(Date.now())
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure-' + stamp + '.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure-' + stamp + '.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'failure-' + stamp + '.json'), JSON.stringify({ error: String(error), errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(temporary, { recursive: true, force: true }) }
})
