import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
function wave(samples = 24000) {
  const bytes = Buffer.alloc(44 + samples * 2)
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40)
  return bytes
}

test('local audio, video, PDF and files upload, play, preview, copy, move, recover and survive restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-media-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-media-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes/Moved'), { recursive: true }); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Local media', createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {}, blocks: ['audio', 'video', 'pdf', 'file'].map(id => ({ id: 'drop-' + id, type: 'paragraph', content: [{ type: 'text', text: id === 'pdf' ? '' : 'Insert ' + id, styles: {} }] })) }
  note.blocks.push(...Array.from({ length: 40 }, (_, index) => ({ id: 'tail-' + index, type: 'paragraph', content: [{ type: 'text', text: 'Media document paragraph ' + index, styles: {} }] })))
  await writeFile(join(root, 'Notes/media.rove.json'), JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true, path = 'Notes/media.rove.json'
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const editor = () => page.locator('section[data-library-overlay]')
  const title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const card = (type: string) => editor().locator('[data-document-attachment=' + type + ']')
  const read = async () => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteDocument
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(title()).toBeEnabled()
  }
  const drop = async (name: string, mime: string, bytes: Buffer, anchor: string) => {
    const transfer = await page.evaluateHandle(({ name, mime, data }) => {
      const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(data), char => char.charCodeAt(0))], name, { type: mime })); return transfer
    }, { name, mime, data: bytes.toString('base64') })
    const target = editor().locator('[data-id="drop-' + anchor + '"] .bn-inline-content').first()
    await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
    await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 8, clientY: rect.y + 8 }); await transfer.dispose()
    await expect.poll(async () => (await read()).blocks.some(block => block.props?.name === name && String(block.props?.url).startsWith('rove-asset:'))).toBe(true)
  }
  const play = async (type: 'audio' | 'video') => {
    await card(type).scrollIntoViewIfNeeded()
    const player = card(type).locator(type)
    await expect.poll(() => player.evaluate(node => Number.isFinite((node as HTMLMediaElement).duration) && (node as HTMLMediaElement).readyState >= 2)).toBe(true)
    await player.evaluate(async node => { const media = node as HTMLMediaElement; media.muted = true; media.currentTime = 0; await media.play() })
    await expect.poll(() => player.evaluate(node => (node as HTMLMediaElement).currentTime)).toBeGreaterThan(0.15)
    if (type === 'video') {
      const color = await player.evaluate(node => { const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node as HTMLVideoElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data] })
      expect(Math.max(color[0]!, color[2]!)).toBeGreaterThan(170)
    }
    await player.evaluate(node => (node as HTMLMediaElement).pause())
  }
  const playback: Record<string, unknown> = {}
  const settledPlayback = async (stage: string) => {
    await play('audio'); await play('video')
    playback[stage] = await editor().locator('audio, video').evaluateAll(nodes => nodes.map(node => {
      const media = node as HTMLMediaElement
      return { tag: node.tagName, paused: media.paused, time: media.currentTime, ready: media.readyState, duration: media.duration, hasSource: media.hasAttribute('src') }
    }))
  }
  const details = async (target: Locator, name: string, caption: string) => {
    await target.getByRole('button', { name: 'Attachment details', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Attachment details', exact: true })
    await dialog.getByRole('textbox', { name: 'Display name', exact: true }).fill(name)
    await dialog.getByRole('textbox', { name: 'Attachment caption', exact: true }).fill(caption)
    await dialog.getByRole('button', { name: 'Apply attachment details', exact: true }).click()
  }
  try {
    await launch()
    const wav = wave(), text = Buffer.from('A local attachment with exact bytes.\n'), pdf = Buffer.from(pdfFixture())
    const video = Buffer.from(await page!.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 96; canvas.height = 64
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const chunks: BlobPart[] = []
      const stopped = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); let frame = 0
      const timer = setInterval(() => { context.fillStyle = frame++ % 2 ? '#ee1111' : '#1111ee'; context.fillRect(0, 0, 96, 64) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1400)); clearInterval(timer); recorder.stop()
      const result = await stopped; stream.getTracks().forEach(track => track.stop())
      return btoa(String.fromCharCode(...new Uint8Array(await result.arrayBuffer())))
    }), 'base64')
    await drop('voice.wav', 'audio/wav', wav, 'audio'); await play('audio')
    await drop('clip.webm', 'video/webm', video, 'video'); await play('video')
    await test.step('insert PDF through slash menu and the editor upload panel', async () => {
      await editor().locator('[data-id="drop-pdf"] .bn-inline-content').first().click()
      await page!.keyboard.type('/pdf')
      await expect(page!.locator('.bn-suggestion-menu')).toContainText('PDF attachment')
      await page!.keyboard.press('Enter')
      await card('file').getByRole('button', { name: 'Add file', exact: true }).click()
      await page!.locator('.bn-panel input[type=file]').setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: pdf })
      await expect.poll(async () => (await read()).blocks.some(block => block.props?.name === 'report.pdf' && String(block.props?.url).startsWith('rove-asset:'))).toBe(true)
      await page!.keyboard.press('Escape')
    })
    await drop('snapshot.txt', 'text/plain', text, 'file')
    await details(card('audio'), 'Voice sample.wav', 'An audio caption')
    await details(card('video'), 'Video sample.webm', 'A video caption')
    await expect.poll(async () => JSON.stringify(await read())).toContain('An audio caption')
    await test.step('video presentation settings persist and can restore the player', async () => {
      await card('video').getByRole('button', { name: 'Attachment details', exact: true }).click()
      const dialog = page!.getByRole('dialog', { name: 'Attachment details', exact: true })
      await dialog.getByRole('checkbox', { name: 'Show media player', exact: true }).uncheck()
      await dialog.getByRole('spinbutton', { name: 'Media width', exact: true }).fill('240')
      await dialog.getByRole('button', { name: 'Apply attachment details', exact: true }).click()
      await expect(card('video').locator('video')).toHaveCount(0)
      await expect.poll(async () => (await read()).blocks.find(block => block.type === 'video')!.props).toMatchObject({ showPreview: false, previewWidth: 240 })
      await card('video').getByRole('button', { name: 'Attachment details', exact: true }).click()
      await dialog.getByRole('checkbox', { name: 'Show media player', exact: true }).check()
      await dialog.getByRole('button', { name: 'Apply attachment details', exact: true }).click()
      await play('video'); await expect(card('video').locator('video')).toHaveCSS('width', '240px')
    })
    await test.step('replacement stays staged until applied and joins ordinary undo history', async () => {
      const original = (await read()).blocks.find(block => block.type === 'audio')!
      const replacement = { name: 'voice-v2.wav', mimeType: 'audio/wav', buffer: wave(16000) }
      const dialog = page!.getByRole('dialog', { name: 'Attachment details', exact: true })
      await card('audio').getByRole('button', { name: 'Attachment details', exact: true }).click()
      await dialog.locator('input[type=file]').setInputFiles(replacement)
      await expect(dialog.getByRole('textbox', { name: 'Display name', exact: true })).toHaveValue(replacement.name)
      await dialog.getByRole('button', { name: 'Close attachment details', exact: true }).click()
      expect((await read()).blocks.find(block => block.type === 'audio')!.props).toEqual(original.props)
      await card('audio').getByRole('button', { name: 'Attachment details', exact: true }).click()
      await dialog.locator('input[type=file]').setInputFiles(replacement)
      await expect(dialog.getByRole('textbox', { name: 'Display name', exact: true })).toHaveValue(replacement.name)
      await dialog.getByRole('button', { name: 'Apply attachment details', exact: true }).click()
      await expect.poll(async () => (await read()).blocks.find(block => block.type === 'audio')!.props?.name).toBe(replacement.name)
      await play('audio')
      await expect.poll(() => card('audio').locator('audio').evaluate(node => (node as HTMLMediaElement).duration)).toBe(2)
      await editor().locator('.bn-editor').focus(); await page!.keyboard.press('Control+z')
      await expect.poll(async () => (await read()).blocks.find(block => block.type === 'audio')!.props).toEqual(original.props)
      await play('audio')
      await expect.poll(() => card('audio').locator('audio').evaluate(node => (node as HTMLMediaElement).duration)).toBe(3)
      await editor().locator('.bn-editor').focus(); await page!.keyboard.press('Control+Shift+z')
      await expect.poll(async () => (await read()).blocks.find(block => block.type === 'audio')!.props?.name).toBe(replacement.name)
      await editor().locator('.bn-editor').focus(); await page!.keyboard.press('Control+z')
      await expect.poll(async () => (await read()).blocks.find(block => block.type === 'audio')!.props).toEqual(original.props)
    })
    const pdfCard = () => card('file').filter({ has: page.getByRole('button', { name: 'report.pdf', exact: true }) })
    const fileCard = () => card('file').filter({ has: page.getByRole('button', { name: 'snapshot.txt', exact: true }) })
    await test.step('offscreen players release resources without collapsing document layout', async () => {
      await play('audio'); await play('video')
      const audioHeight = await card('audio').locator('audio').evaluate(node => node.getBoundingClientRect().height)
      const videoHeight = await card('video').locator('video').evaluate(node => node.getBoundingClientRect().height)
      await editor().locator('[data-id="tail-39"] .bn-inline-content').first().scrollIntoViewIfNeeded()
      await expect(card('audio').locator('audio')).toHaveCount(1)
      await expect(card('video').locator('video')).toHaveCount(1)
      await expect.poll(() => card('audio').locator('audio').evaluate(node => node.hasAttribute('src'))).toBe(false)
      await expect.poll(() => card('video').locator('video').evaluate(node => node.hasAttribute('src'))).toBe(false)
      expect(await card('audio').locator('audio').evaluate(node => node.getBoundingClientRect().height)).toBeCloseTo(audioHeight, 0)
      expect(await card('video').locator('video').evaluate(node => node.getBoundingClientRect().height)).toBeCloseTo(videoHeight, 0)
      await play('audio'); await play('video')
      await card('audio').scrollIntoViewIfNeeded()
      await card('audio').locator('audio').evaluate(async node => { const audio = node as HTMLAudioElement; audio.loop = true; audio.currentTime = 0; await audio.play() })
      await editor().locator('[data-id="tail-39"] .bn-inline-content').first().scrollIntoViewIfNeeded()
      await expect.poll(() => card('audio').locator('audio').evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(0.2)
      expect(await card('audio').locator('audio').evaluate(node => node.hasAttribute('src'))).toBe(true)
      await card('audio').locator('audio').evaluate(node => { const audio = node as HTMLAudioElement; audio.pause(); audio.loop = false })
      await expect.poll(() => card('audio').locator('audio').evaluate(node => node.hasAttribute('src'))).toBe(false)
    })
    const download = join(root, 'downloaded.txt')
    const nativeWindow = await app!.browserWindow(page!)
    await nativeWindow.evaluate((win, destination) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination)) }, download)
    await fileCard().scrollIntoViewIfNeeded()
    await fileCard().getByRole('link', { name: 'Save attachment copy', exact: true }).click()
    await expect.poll(async () => readFile(download).catch(() => Buffer.alloc(0))).toEqual(text)
    await pdfCard().scrollIntoViewIfNeeded()
    await pdfCard().getByRole('button', { name: 'Preview attachment', exact: true }).click()
    await expect(page!.locator('[data-pdf-preview] canvas')).toHaveCount(2)
    for (const [index, channel] of [[0, 0], [1, 2]]) {
      const canvas = page!.locator('[data-pdf-preview] canvas').nth(index!)
      await expect(canvas).toBeVisible()
      expect(await canvas.evaluate((node, channel) => { const canvas = node as HTMLCanvasElement; return canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[channel] }, channel!)).toBeGreaterThan(180)
    }
    await settledPlayback('afterPdfPane')
    await page!.screenshot({ path: join(artifacts, '01-local-media-and-pdf.png') })
    await page!.getByRole('button', { name: 'Files', exact: true }).click()
    await actions('Move or rename document')
    const move = page!.getByRole('dialog', { name: 'Move or rename document', exact: true })
    await move.getByLabel('File name', { exact: true }).fill('media')
    await move.getByLabel('Location', { exact: true }).selectOption('Notes/Moved')
    await move.getByRole('button', { name: 'Apply location', exact: true }).click(); path = 'Notes/Moved/media.rove.json'
    await expect.poll(async () => (await read()).title).toBe('Local media')
    await actions('Duplicate document'); await expect(title()).toHaveValue('Local media (Copy)')
    const copy = (await readdir(join(root, 'Notes/Moved'))).find(name => name !== 'media.rove.json' && name.endsWith('.rove.json'))!
    path = 'Notes/Moved/' + copy
    const saved = await read()
    const byName: Record<string, Buffer> = { 'Voice sample.wav': wav, 'Video sample.webm': video, 'report.pdf': pdf, 'snapshot.txt': text }
    for (const block of saved.blocks.filter(block => block.props?.url)) {
      const assetPath = decodeURIComponent(String(block.props!.url).slice('rove-asset:'.length).split('#')[0]!)
      expect(await readFile(join(root, assetPath))).toEqual(byName[String(block.props!.name)])
    }
    await app!.close(); app = undefined; await launch()
    await expect(title()).toHaveValue('Local media (Copy)'); await play('audio'); await play('video')
    await expect(card('video').locator('video')).toHaveCSS('width', '240px')
    const audio = (await read()).blocks.find(block => block.type === 'audio')!
    const audioPath = join(root, decodeURIComponent(String(audio.props!.url).slice('rove-asset:'.length).split('#')[0]!))
    await actions('Open source editor'); await rm(audioPath)
    await page!.getByRole('region', { name: 'Text editor', exact: true }).getByRole('tab', { name: 'Local media (Copy)', exact: true }).click()
    await card('audio').scrollIntoViewIfNeeded(); await expect(card('audio').getByRole('alert')).toContainText('could not be loaded')
    await writeFile(audioPath, wav); await card('audio').getByRole('button', { name: 'Retry attachment', exact: true }).click(); await play('audio')
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page!.getByRole('region', { name: '文档编辑器', exact: true })).toBeVisible()
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 800)))
    await settledPlayback('afterLocaleThemeAndResize')
    await page!.screenshot({ path: join(artifacts, '02-media-chinese-light.png') })
    await writeFile(join(artifacts, 'playback-checkpoints.json'), JSON.stringify(playback, null, 2))
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) await writeFile(join(artifacts, 'media-state.json'), JSON.stringify(await editor().locator('audio, video').evaluateAll(nodes => nodes.map(node => {
      const media = node as HTMLMediaElement, rect = media.getBoundingClientRect()
      return { tag: node.tagName, paused: media.paused, ended: media.ended, time: media.currentTime, ready: media.readyState, source: media.getAttribute('src'), rect: { top: rect.top, bottom: rect.bottom, height: rect.height } }
    })), null, 2)).catch(() => {})
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
