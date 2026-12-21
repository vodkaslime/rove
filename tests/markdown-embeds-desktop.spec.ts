import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
function wav(seconds: number) {
  const audio = Buffer.alloc(44 + 16000 * seconds); audio.write('RIFF'); audio.writeUInt32LE(audio.length - 8, 4); audio.write('WAVEfmt ', 8)
  audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22); audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28)
  audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34); audio.write('data', 36); audio.writeUInt32LE(audio.length - 44, 40); return audio
}

test('Markdown embeds render original media and retain source, playback ownership, undo and recovery', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-embeds-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-markdown-embeds-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'docs')); await mkdir(join(root, 'media'))
  const settings = join(profile, 'settings.json'), svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#16c466"/></svg>'
  const images = '\ufeff---\r\ncover: "![hidden](missing-header.png)"\r\n---\r\n# Local images\n\n![A \\[label\\] &amp;](<../media/photo one.svg> "Image title")\n\n![Reference][shot]\n\n![[../media/photo one.svg|120x60]]\n\n![Short][]\n\n![Shortcut]\n\n[SHOT]: <../media/photo one.svg> "Reference title"\n[Short]: <../media/photo one.svg>\n[Shortcut]: <../media/photo one.svg>\n'
  const media = '# Media\n\n![Voice][voice]\n\n![[../media/clip.webm|320x180]]\n\n![[../media/report.pdf]]\n\n' + 'A passage for scrolling beyond the media.\n\n'.repeat(1200) + '[voice]: ../media/tone.wav "Listen"'
  const far = '# Distant definition\n\n![Distant][end]\n\n' + 'A paragraph well beyond the visible viewport.\n\n'.repeat(8000) + '[end]: <../media/photo one.svg> "Distant"\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(join(root, 'docs/images.md'), images)
  await writeFile(join(root, 'docs/media.md'), media); await writeFile(join(root, 'docs/far.md'), far); await writeFile(join(root, 'docs/missing.md'), '# Missing\n\n![Missing](../media/missing.svg)\n')
  await writeFile(join(root, 'docs/import.md'), '# Imported media\n\n')
  await writeFile(join(root, 'media/photo one.svg'), svg); await writeFile(join(root, 'media/tone.wav'), wav(60)); await writeFile(join(root, 'media/replacement.wav'), wav(30)); await writeFile(join(root, 'media/report.pdf'), pdfFixture())
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const mode = () => shell().getByLabel('Markdown view', { exact: true })
  const scroll = () => shell().locator('.cm-scroller')
  const scrollToEdge = async (bottom: boolean) => {
    const box = (await scroll().boundingBox())!, distance = await scroll().evaluate(node => node.scrollHeight)
    await page.mouse.move(box.x + box.width / 2, box.y + 20)
    // Actual wheel input releases retained reading geometry before scrolling.
    await page.mouse.wheel(0, (bottom ? 1 : -1) * distance)
  }
  const choose = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    await mode().focus()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-14000) })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const win = await app.browserWindow(page); await win.evaluate(win => win.setContentSize(1040, 1000))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (first) await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    first = false
  }
  const playAudio = async () => {
    const audio = shell().locator('[data-markdown-embed="audio"] audio'); await expect(audio).toBeVisible()
    await expect.poll(() => audio.evaluate((node: HTMLAudioElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    const handle = await audio.elementHandle(); if (!handle) throw new Error('Missing audio element')
    await handle.evaluate(async node => { const audio = node as HTMLAudioElement; audio.muted = true; await audio.play() })
    await expect.poll(() => handle.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(0.15); return handle
  }
  try {
    await launch()
    const clip = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 96; canvas.height = 64
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks: BlobPart[] = []
      const stopped = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); const timer = setInterval(() => { context.fillStyle = '#ee1111'; context.fillRect(0, 0, 96, 64) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1400)); clearInterval(timer); recorder.stop()
      const result = await stopped; stream.getTracks().forEach(track => track.stop()); return [...new Uint8Array(await result.arrayBuffer())]
    }); await writeFile(join(root, 'media/clip.webm'), Buffer.from(clip))
    await choose('import.md'); await text().press('Control+End')
    const chooser = page.waitForEvent('filechooser'); await shell().getByLabel('Editor actions', { exact: true }).click()
    await shell().getByRole('button', { name: 'Insert attachments', exact: true }).click()
    await (await chooser).setFiles([{ name: 'imported.wav', mimeType: 'audio/wav', buffer: wav(3) }, { name: 'imported.webm', mimeType: 'video/webm', buffer: Buffer.from(clip) }])
    await expect.poll(() => readFile(join(root, 'docs/import.md'), 'utf8')).toContain('![imported.webm]')
    await mode().focus()
    for (const kind of ['audio', 'video']) {
      const imported = shell().locator('[data-markdown-embed="' + kind + '"] ' + kind)
      await expect.poll(() => imported.evaluate((node: HTMLMediaElement) => node.readyState)).toBeGreaterThanOrEqual(2)
      await imported.evaluate(async (node: HTMLMediaElement) => { node.muted = true; await node.play() })
      await expect.poll(() => imported.evaluate((node: HTMLMediaElement) => node.currentTime)).toBeGreaterThan(0.15)
      await imported.evaluate((node: HTMLMediaElement) => node.pause())
    }
    await choose('images.md')
    const picture = shell().getByRole('img', { name: 'A [label] &', exact: true })
    await expect(picture).toBeVisible(); await expect.poll(() => picture.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)
    expect(await picture.evaluate((node: HTMLImageElement) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data] })).toEqual([22, 196, 102, 255])
    await expect(shell().getByRole('img', { name: 'Reference', exact: true })).toBeVisible()
    await expect(shell().locator('.rove-markdown-media[title="Reference title"]')).toHaveCount(1)
    const wiki = shell().getByRole('img', { name: 'photo one.svg', exact: true }); await expect(wiki).toBeVisible()
    expect(await wiki.evaluate(node => Math.round(node.getBoundingClientRect().height))).toBe(60)
    expect(await wiki.evaluate(node => Math.round(node.parentElement!.getBoundingClientRect().width))).toBe(120)
    await expect(shell().getByRole('img', { name: 'Short', exact: true })).toBeVisible(); await expect(shell().getByRole('img', { name: 'Shortcut', exact: true })).toBeVisible()
    expect(await readFile(join(root, 'docs/images.md'), 'utf8')).toBe(images)
    await page.screenshot({ path: join(artifacts, '01-images-dark.png') })
    await mode().selectOption('source'); await expect(shell().locator('.rove-markdown-media')).toHaveCount(0); await mode().selectOption('live'); await mode().focus()
    expect(await readFile(join(root, 'docs/images.md'), 'utf8')).toBe(images)
    await picture.hover(); await shell().locator('[data-markdown-embed=image]').filter({ has: page.getByRole('img', { name: 'A [label] &', exact: true }) }).getByRole('button', { name: 'Edit image source', exact: true }).click()
    await expect(text()).toBeFocused(); await expect(text()).toContainText('![A \\[label\\] &amp;]'); await mode().focus()

    await choose('far.md'); await expect(shell().getByRole('img', { name: 'Distant', exact: true })).toBeVisible()
    await expect.poll(() => shell().getByRole('img', { name: 'Distant', exact: true }).evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)
    expect(await readFile(join(root, 'docs/far.md'), 'utf8')).toBe(far)

    await choose('media.md'); let audio = await playAudio()
    const player = shell().locator('[data-markdown-embed="video"] video'); await expect(player).toBeVisible()
    await expect.poll(() => player.evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    await player.evaluate(async (node: HTMLVideoElement) => { node.muted = true; node.loop = true; await node.play() })
    await expect.poll(() => player.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0.15)
    expect(await player.evaluate((node: HTMLVideoElement) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node, 0, 0, 1, 1); return context.getImageData(0, 0, 1, 1).data[0] })).toBeGreaterThan(170)
    await player.evaluate((node: HTMLVideoElement) => node.pause())
    await page.screenshot({ path: join(artifacts, '02-media-dark.png') })
    await text().press('Control+Home')
    const cdp = await page.context().newCDPSession(page)
    try {
      await cdp.send('Input.imeSetComposition', { text: '中文输入', selectionStart: 4, selectionEnd: 4 })
      expect(await audio.evaluate(node => node.isConnected && !(node as HTMLAudioElement).paused)).toBe(true)
      await cdp.send('Input.insertText', { text: '中文输入完成' })
    } finally { await cdp.detach() }
    await expect.poll(() => readFile(join(root, 'docs/media.md'), 'utf8')).toBe('中文输入完成' + media)
    await text().press('Control+z'); await expect.poll(() => readFile(join(root, 'docs/media.md'), 'utf8')).toBe(media)
    await mode().focus()
    expect(await shell().locator('[data-markdown-embed="audio"] audio').evaluate((node, original) => node === original, audio)).toBe(true)
    const beforeTyping = await audio.evaluate(node => (node as HTMLAudioElement).currentTime)
    await text().press('Control+Home'); await page.keyboard.insertText('Prelude\n\n'); await mode().focus()
    await expect.poll(() => readFile(join(root, 'docs/media.md'), 'utf8')).toBe('Prelude\n\n' + media)
    expect(await audio.evaluate(node => node.isConnected && !(node as HTMLAudioElement).paused)).toBe(true)
    expect(await shell().locator('[data-markdown-embed="audio"] audio').evaluate((node, original) => node === original, audio)).toBe(true)
    expect(await audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(beforeTyping)

    const pausedVideo = await player.elementHandle()
    await scrollToEdge(true); await expect(shell().locator('[data-markdown-embed="audio"] audio')).toHaveCount(0)
    const offscreenTime = await audio.evaluate(node => (node as HTMLAudioElement).currentTime)
    await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(offscreenTime + 0.15)
    await expect.poll(() => pausedVideo!.evaluate(node => node.getAttribute('src'))).toBe(null)
    await scrollToEdge(false); await expect(shell().locator('[data-markdown-embed="audio"] audio')).toBeVisible()
    expect(await shell().locator('[data-markdown-embed="audio"] audio').evaluate((node, original) => node === original, audio)).toBe(true)
    await scrollToEdge(true); await expect(shell().locator('[data-markdown-embed="audio"] audio')).toHaveCount(0)
    await audio.evaluate(node => (node as HTMLAudioElement).pause()); await expect.poll(() => audio.evaluate(node => node.getAttribute('src'))).toBe(null)
    await expect(shell().locator('[data-markdown-playback] audio')).toHaveCount(0)
    await scrollToEdge(false); audio = await playAudio()

    // A reference edited far below the player invalidates the old lease, even
    // while that player is detached for viewport virtualization.
    await text().press('Control+End'); await text().press('Home'); await text().press('Shift+End'); await page.keyboard.insertText('[voice]: ../media/replacement.wav "Replacement"')
    await expect.poll(() => audio.evaluate(node => node.getAttribute('src'))).toBe(null)
    await expect.poll(() => readFile(join(root, 'docs/media.md'), 'utf8')).toBe('Prelude\n\n' + media.replace('[voice]: ../media/tone.wav "Listen"', '[voice]: ../media/replacement.wav "Replacement"'))
    await text().press('Control+z'); await expect.poll(() => readFile(join(root, 'docs/media.md'), 'utf8')).toBe('Prelude\n\n' + media)
    await text().press('Control+Home'); await mode().focus(); audio = await playAudio()
    await mode().selectOption('source'); await expect.poll(() => audio.evaluate(node => node.getAttribute('src'))).toBe(null)
    await mode().selectOption('live'); await mode().focus(); audio = await playAudio()
    const audioBlock = shell().locator('[data-markdown-embed="audio"]'); await audioBlock.hover()
    await audioBlock.getByRole('button', { name: 'Edit embed source', exact: true }).click()
    await expect.poll(() => audio.evaluate(node => node.getAttribute('src'))).toBe(null)
    await text().press('Home'); await text().press('Shift+End'); await text().press('Backspace')
    await expect.poll(() => readFile(join(root, 'docs/media.md'), 'utf8')).toBe('Prelude\n\n' + media.replace('![Voice][voice]', ''))
    await text().press('Control+z'); await expect.poll(() => readFile(join(root, 'docs/media.md'), 'utf8')).toBe('Prelude\n\n' + media)
    await mode().focus(); audio = await playAudio()
    await choose('images.md'); await expect.poll(() => audio.evaluate(node => node.getAttribute('src'))).toBe(null)

    await choose('media.md')
    const file = shell().locator('[data-markdown-embed="file"][data-resource-path="media/report.pdf"]'); await file.hover()
    await file.getByRole('button', { name: 'Preview attachment', exact: true }).click()
    const library = page.getByRole('dialog', { name: 'Document attachments', exact: true }); await expect(library).toBeVisible()
    await library.getByRole('button', { name: 'Preview attachment', exact: true }).click(); await expect(page.locator('[data-pdf-preview] canvas')).toHaveCount(2)
    for (const [index, channel] of [[0, 0], [1, 2]]) expect(await page.locator('[data-pdf-preview] canvas').nth(index!).evaluate((node, channel) => { const canvas = node as HTMLCanvasElement; return canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[channel] }, channel!)).toBeGreaterThan(180)
    await choose('missing.md'); await expect(shell().getByRole('button', { name: 'Retry image', exact: true })).toBeVisible()
    await writeFile(join(root, 'media/missing.svg'), svg); await shell().getByRole('button', { name: 'Retry image', exact: true }).click()
    await expect.poll(() => shell().getByRole('img', { name: 'Missing', exact: true }).evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)

    await choose('media.md'); audio = await playAudio()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect.poll(() => audio.evaluate(node => node.getAttribute('src'))).toBe(null)
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await choose('media.md'); await expect.poll(() => shell().locator('[data-markdown-embed="audio"] audio').evaluate((node: HTMLAudioElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    expect(await shell().locator('[data-markdown-embed="audio"] audio').evaluate((node: HTMLAudioElement) => node.paused)).toBe(true)
    audio = await playAudio()
    await writeFile(join(root, 'docs/media.md'), 'Prelude\n\n' + media.replace('../media/tone.wav', '../media/replacement.wav'))
    await expect.poll(() => audio.evaluate(node => node.getAttribute('src'))).toBe(null)
    await expect.poll(() => shell().locator('[data-resource-path="media/replacement.wav"] audio').evaluate((node: HTMLAudioElement) => node.duration)).toBe(30)
    await writeFile(join(root, 'docs/media.md'), 'Prelude\n\n' + media)
    await expect.poll(() => shell().locator('[data-resource-path="media/tone.wav"] audio').evaluate((node: HTMLAudioElement) => node.duration)).toBe(60)
    await app!.close(); app = undefined; await launch(); await choose('images.md')
    await expect(shell().getByRole('img', { name: 'A [label] &', exact: true })).toBeVisible(); expect(await readFile(join(root, 'docs/images.md'), 'utf8')).toBe(images)
    await choose('media.md'); expect(await readFile(join(root, 'docs/media.md'), 'utf8')).toBe('Prelude\n\n' + media)
    const preferences = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const win = await app!.browserWindow(page); await win.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(520, 760) })
    const translated = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await expect.poll(() => translated.locator('[data-markdown-embed="video"] video').evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    await translated.locator('[data-markdown-embed="video"] video').evaluate(async (node: HTMLVideoElement) => { node.muted = true; await node.play() })
    await expect.poll(() => translated.locator('[data-markdown-embed="video"] video').evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0.15)
    await translated.locator('[data-markdown-embed="video"] video').evaluate((node: HTMLVideoElement) => node.pause())
    await translated.locator('[data-markdown-embed="audio"]').hover(); await expect(translated.getByRole('button', { name: zh['Edit embed source'], exact: true }).first()).toBeVisible()
    expect(await translated.locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-media-chinese-light.png') })
    await page.getByRole('button', { name: zh['Maximize pane'], exact: true }).last().click()
    await expect.poll(() => translated.locator('[data-markdown-embed="video"] video').evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    expect(await translated.locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await translated.getByRole('textbox', { name: zh['Editor text'], exact: true }).press('Control+Home')
    await translated.getByLabel(zh['Markdown view'], { exact: true }).focus()
    const resizedAudio = translated.locator('[data-markdown-embed="audio"] audio')
    await expect.poll(() => resizedAudio.evaluate((node: HTMLAudioElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    await resizedAudio.evaluate(async (node: HTMLAudioElement) => { node.muted = true; await node.play() })
    await expect.poll(() => resizedAudio.evaluate((node: HTMLAudioElement) => node.currentTime)).toBeGreaterThan(0.15)
    await resizedAudio.evaluate((node: HTMLAudioElement) => node.pause())
    await page.mouse.move(0, 0); await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))))
    await page.screenshot({ path: join(artifacts, '04-media-chinese-light-full.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally {
    await writeFile(join(artifacts, 'stderr.log'), stderr); await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
