import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { markdownResources, resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown attachments keep local bytes, origin, undo, clipboard, previews, repair and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-resources-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-markdown-resources-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'docs')); await mkdir(join(root, 'media'))
  const settings = join(profile, 'settings.json'), path = join(root, 'docs/resources.md'), original = '\ufeff# Resources\r\n\r\nOriginal body.\n\n[Existing audio](../media/tone.wav)\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original); await writeFile(join(root, 'other.md'), '# Other\n')
  const audio = Buffer.alloc(44 + 16000); audio.write('RIFF'); audio.writeUInt32LE(audio.length - 8, 4); audio.write('WAVEfmt ', 8); audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22); audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28); audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34); audio.write('data', 36); audio.writeUInt32LE(16000, 40)
  await writeFile(join(root, 'media/tone.wav'), audio)
  const native = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Welcome', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', tags: [], properties: {}, blocks: [] as unknown[] }
  await writeFile(join(root, 'Notes/welcome.rove.json'), JSON.stringify(native))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = '', release: (() => Promise<void>) | undefined
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const library = () => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const action = async (name: string) => { await shell().getByLabel(/^(Editor actions|Document actions)$/).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const choose = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
  }
  const disk = () => readFile(path, 'utf8')
  const refs = async () => markdownResources('docs/resources.md', await disk())
  const imported = async (name: string, bytes: Buffer) => {
    await expect.poll(async () => (await refs()).find(ref => ref.name === name)?.path).toMatch(/^Notes\/assets\//)
    const ref = (await refs()).find(ref => ref.name === name)!
    expect(await readFile(join(root, ref.path))).toEqual(bytes); return ref
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-14000) })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  const pickFiles = async (files: { name: string; mimeType: string; buffer: Buffer }[]) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), action('Insert attachments')])
    await chooser.setFiles(files)
  }
  const holdUpload = async (name: string) => {
    await page.evaluate(name => {
      const original = Worker.prototype.postMessage, state = window as unknown as { uploadWaiting: boolean; releaseUpload?: () => void }; state.uploadWaiting = false
      Worker.prototype.postMessage = function(message: unknown, ...rest: unknown[]) {
        const request = message as { url?: string }
        if (request?.url && new URL(request.url).pathname === '/api/session/uploadFileBinary' && new URL(request.url).searchParams.get('name') === name) {
          state.uploadWaiting = true; state.releaseUpload = () => { Worker.prototype.postMessage = original; Reflect.apply(original, this, [message, ...rest]); delete state.releaseUpload }
        } else Reflect.apply(original, this, [message, ...rest])
      }
    }, name)
    release = () => page.evaluate(() => (window as unknown as { releaseUpload?: () => void }).releaseUpload?.())
  }
  const waitingUpload = () => expect.poll(() => page.evaluate(() => (window as unknown as { uploadWaiting: boolean }).uploadWaiting)).toBe(true)
  try {
    await launch(); await choose('resources.md')
    const png = await shell().getByRole('tab', { name: 'resources.md', exact: true }).screenshot(), file = Buffer.from('Exact original attachment\r\n中文\n')
    // Center clicks can activate attachment controls; keyboard editing starts with focus.
    await text().focus(); await expect(text()).toBeFocused(); await text().press('Control+End')
    await pickFiles([{ name: '图 [one] #100%.png', mimeType: 'image/png', buffer: png }, { name: 'guide.txt', mimeType: 'text/plain', buffer: file }])
    const image = await imported('图 [one] #100%.png', png); await imported('guide.txt', file)
    expect((await disk()).startsWith(original)).toBe(true)
    expect((await text().innerText()).split('\n').length).toBeGreaterThan(6)
    await text().press('Control+z'); await expect.poll(async () => (await refs()).some(ref => ref.name === 'guide.txt')).toBe(false)
    await text().press('Control+Shift+z'); await imported('guide.txt', file)
    await shell().getByLabel('Markdown view', { exact: true }).focus()
    await expect.poll(() => shell().locator('.rove-markdown-image img').evaluateAll(nodes => nodes.length > 0 && nodes.every(node => (node as HTMLImageElement).naturalWidth > 0))).toBe(true)
    await page.screenshot({ path: join(artifacts, '01-images-dark.png') })

    // Use the actual system clipboard; restore all of its original formats.
    const prior = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      await app!.evaluate(({ clipboard, ClipboardItem }, bytes) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(bytes)], { type: 'image/png' }) })]), [...png])
      const count = (await refs()).filter(ref => ref.image).length
      await text().focus(); await expect(text()).toBeFocused(); await text().press('Control+End'); await text().press('Control+v')
      await expect.poll(async () => (await refs()).filter(ref => ref.image).length).toBe(count + 1)
      const pasted = (await refs()).filter(ref => ref.image).at(-1)!
      const pastedBytes = await readFile(join(root, pasted.path))
      expect(pastedBytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      expect(await app!.evaluate(({ nativeImage }, pair) => nativeImage.createFromBuffer(Buffer.from(pair[0]!)).toBitmap().equals(nativeImage.createFromBuffer(Buffer.from(pair[1]!)).toBitmap()), [[...png], [...pastedBytes]])).toBe(true)
    } finally { await app!.evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), prior); await prior.dispose() }

    await holdUpload('after-switch.png')
    const transfer = await page.evaluateHandle(bytes => { const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(bytes)], 'after-switch.png', { type: 'image/png' })); return data }, [...png])
    await text().scrollIntoViewIfNeeded(); const rect = (await text().boundingBox())!
    await text().dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 12, clientY: rect.y + 12 }); await transfer.dispose(); await waitingUpload()
    await text().press('Control+End'); await page.keyboard.insertText('While uploading\n')
    await choose('other.md'); await release!(); await imported('after-switch.png', png)
    expect(await readFile(join(root, 'other.md'), 'utf8')).toBe('# Other\n'); expect(await disk()).toContain('While uploading')
    await choose('resources.md')

    await holdUpload('after-disable.txt'); await pickFiles([{ name: 'after-disable.txt', mimeType: 'text/plain', buffer: file }]); await waitingUpload()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await release!()
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).some(key => localStorage.getItem(key)?.includes('sha256:')))).toBe(true)
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await imported('after-disable.txt', file)

    await text().focus(); await expect(text()).toBeFocused(); await text().press('Control+End'); await page.keyboard.insertText('\nPending insertion marker\n'); await text().press('ArrowLeft'); await text().press('ArrowLeft')
    await holdUpload('retry-at-caret.txt'); await pickFiles([{ name: 'retry-at-caret.txt', mimeType: 'text/plain', buffer: file }]); await waitingUpload()
    await text().press('Control+a'); await text().press('Backspace'); await text().press('Control+z')
    await expect(text()).toContainText('Original body.')
    await release!(); await shell().getByRole('button', { name: 'Attachment import needs attention', exact: true }).click()
    const imports = shell().getByRole('complementary', { name: 'Attachment imports', exact: true })
    await expect(imports.getByRole('alert')).toContainText('The insertion point changed.')
    await imports.getByRole('button', { name: 'Insert at caret', exact: true }).click(); await imported('retry-at-caret.txt', file)
    await imports.getByRole('button', { name: 'Close editor panel', exact: true }).click()

    const video = Buffer.from(await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 96; canvas.height = 64
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks: BlobPart[] = []
      const stopped = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); const timer = setInterval(() => { context.fillStyle = '#ee1111'; context.fillRect(0, 0, 96, 64) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1400)); clearInterval(timer); recorder.stop()
      const result = await stopped; stream.getTracks().forEach(track => track.stop()); return [...new Uint8Array(await result.arrayBuffer())]
    })), pdf = Buffer.from(pdfFixture())
    await text().focus(); await expect(text()).toBeFocused(); await text().press('Control+End')
    await pickFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: video }, { name: 'report.pdf', mimeType: 'application/pdf', buffer: pdf }])
    await imported('clip.webm', video); await imported('report.pdf', pdf)

    await writeFile(join(root, 'Notes/welcome.rove.json'), JSON.stringify({ ...native, blocks: [{ id: 'shared', type: 'image', props: { url: resourceUrl(image.path), name: image.name } }] }))
    await shell().locator('[data-markdown-link="../media/tone.wav"]').click({ modifiers: ['Control'] })
    await expect(library()).toBeVisible()
    await library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button').filter({ hasText: 'tone.wav' }).click()
    await expect.poll(() => library().locator('audio').evaluate((node: HTMLAudioElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    await library().locator('audio').evaluate(async (node: HTMLAudioElement) => { node.muted = true; await node.play() })
    await expect.poll(() => library().locator('audio').evaluate((node: HTMLAudioElement) => node.currentTime)).toBeGreaterThan(0.1)
    await library().locator('audio').evaluate((node: HTMLAudioElement) => node.pause())
    await expect(library().getByRole('button', { name: 'Check file integrity', exact: true })).toHaveCount(0)
    await library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button').filter({ hasText: 'clip.webm' }).click()
    await expect.poll(() => library().locator('video').evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    await library().locator('video').evaluate(async (node: HTMLVideoElement) => { node.muted = true; await node.play() })
    await expect.poll(() => library().locator('video').evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0.1)
    expect(await library().locator('video').evaluate((node: HTMLVideoElement) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node, 0, 0, 1, 1); return context.getImageData(0, 0, 1, 1).data[0] })).toBeGreaterThan(170)
    await library().locator('video').evaluate((node: HTMLVideoElement) => node.pause())
    await library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button').filter({ hasText: image.name }).click()
    await expect(library().getByRole('button', { name: 'Welcome', exact: true })).toBeVisible()
    const destination = join(root, 'download.png'), win = await app!.browserWindow(page)
    await win.evaluate((window, destination) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination)) }, destination)
    await library().getByRole('link', { name: 'Save attachment copy', exact: true }).click(); await expect.poll(() => readFile(destination).catch(() => undefined)).toEqual(png)
    await library().getByRole('button', { name: 'Welcome', exact: true }).click()
    await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Welcome')
    await action('Document attachments'); await library().getByRole('button', { name: 'Resources', exact: true }).click()
    await expect(shell().getByRole('tab', { name: 'resources.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(text()).toContainText('Original body.')

    await rm(join(root, image.path)); await app!.close(); app = undefined; await launch(); await choose('resources.md')
    await shell().getByLabel('Markdown view', { exact: true }).focus(); await expect(shell().getByRole('button', { name: 'Retry image', exact: true })).toBeVisible()
    const beforeRepair = await disk(); await action('Document attachments')
    await library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button').filter({ hasText: image.name }).click()
    await library().getByLabel('Original attachment file', { exact: true }).setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: png })
    await expect(library().getByRole('status').filter({ hasText: 'Attachment restored.' })).toBeVisible()
    await expect.poll(() => library().getByRole('img', { name: image.name }).evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0)
    expect(await disk()).toBe(beforeRepair)
    await page.screenshot({ path: join(artifacts, '02-attachment-library-dark.png') })
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await expect(shell().getByRole('button', { name: 'Retry image', exact: true })).toHaveCount(0)
    await expect.poll(() => shell().locator('.rove-markdown-image img').evaluateAll(nodes => nodes.length > 0 && nodes.every(node => (node as HTMLImageElement).naturalWidth > 0))).toBe(true)
    await action('Document attachments')
    await library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button').filter({ hasText: 'report.pdf' }).click()
    await library().getByRole('button', { name: 'Preview attachment', exact: true }).click()
    await expect(page.locator('[data-pdf-preview] canvas')).toHaveCount(2)
    for (const [index, channel] of [[0, 0], [1, 2]]) {
      const canvas = page.locator('[data-pdf-preview] canvas').nth(index!)
      // PDF canvases mount before asynchronous rendering; visibility follows a completed page.
      await expect(canvas).toBeVisible()
      await expect.poll(() => canvas.evaluate((node, channel) => { const image = node as HTMLCanvasElement; return image.getContext('2d')!.getImageData(image.width / 2, image.height / 2, 1, 1).data[channel] }, channel!)).toBeGreaterThan(180)
    }
    await action('Document attachments')
    const preferences = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const narrowWindow = await app!.browserWindow(page); await narrowWindow.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(520, 700) })
    const translated = page.getByRole('dialog', { name: zh['Document attachments'], exact: true })
    await expect(translated.getByRole('button', { name: zh['Close document panel'], exact: true })).toBeVisible()
    expect(await translated.evaluate(node => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= innerWidth)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-attachment-library-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, url: page?.url() }, null, 2))
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally {
    await release?.().catch(() => {}); await writeFile(join(artifacts, 'stderr.log'), stderr)
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
