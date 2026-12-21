import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
function wave(seconds: number) {
  const data = Buffer.alloc(44 + seconds * 16000); data.write('RIFF'); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(8000, 24); data.writeUInt32LE(16000, 28)
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(data.length - 44, 40); return data
}

test('multiline embeds retain exact local writing, container semantics, playback and DOM-owned cleanup', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-multiline-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/markdown-multiline-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'docs')); await mkdir(join(root, 'media')); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#16c466"/></svg>'
  await writeFile(join(root, 'media/green.svg'), svg); await writeFile(join(root, 'media/tone.wav'), wave(60)); await writeFile(join(root, 'media/replacement.wav'), wave(30))
  const pdf = Buffer.from(pdfFixture()), digest = createHash('sha256').update(pdf).digest('hex'), asset = `Notes/assets/${digest}/report.pdf`
  await mkdir(join(root, `Notes/assets/${digest}`), { recursive: true }); await writeFile(join(root, asset), pdf); await writeFile(join(root, 'media/report.pdf'), pdf)
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'PDF source', createdAt: '2026-12-12T00:00:00.000Z', updatedAt: '2026-12-12T00:00:00.000Z', tags: [], properties: {}, blocks: [
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A retained native PDF.', styles: {} }] },
    { id: 'pdf', type: 'file', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#application%2Fpdf', name: 'report.pdf', caption: '' } },
  ] }
  await writeFile(join(root, 'Notes/source.rove.json'), JSON.stringify(native))
  const images = '\ufeff# Multiline images\r\n\r\nBefore ![Wrapped\r\ncaption](\r\n../media/green.svg\r\n"Hover title"\r\n) after.\r\n\r\n> - ![Quoted\r\n>   image](\r\n>   ../media/green.svg\r\n>   )\r\n\r\nEnd of writing.\r\n'
  const media = '# Multiline media\n\n![Voice\nrecording][voice]\n\n![Video](\n../media/clip.webm\n)\n\n![Report\npages](../media/report.pdf#page=2)\n\n' + 'A later paragraph for viewport testing.\n\n'.repeat(1500) + '[voice]: ../media/tone.wav "Listen"\n'
  const dense = '# Dense media\n\n' + Array.from({ length: 300 }, (_, index) => `> - ![Dense ${index}\n>   caption](../media/green.svg)\n>\n`).join('') + '\nEnd of dense media.\n'
  const metadata = '\ufeff---\nimage: "![Hidden\ncaption](../media/green.svg)"\nlong: "' + 'x'.repeat(70000) + '"\n---\n\n![Visible\ncaption](../media/green.svg)\n\nEnd.\n'
  const reading = '# Reading positions\n\n' + Array.from({ length: 1000 }, (_, index) => `Reading paragraph ${index}: retain this passage.\n\n`).join('')
  const linked = '# Multiline reference\n\n> ![Guide\n> section](target.md#Details)\n\nAfter reference.\n'
  const cleanup = '# Lifetime\n\n![PDF\nsource](' + documentLink({ documentId: native.id }) + ')\n\n$$\nx^2\n$$\n\nAfter previews.\n'
  const target = '# Target\n\n## Details\n\n**Original section.**\n\n![Section image](../media/green.svg)\n\n## Other\n\nOutside the section.\n'
  for (const [name, content] of Object.entries({ 'images.md': images, 'media.md': media, 'dense.md': dense, 'metadata.md': metadata, 'reading.md': reading, 'linked.md': linked, 'cleanup.md': cleanup, 'target.md': target })) await writeFile(join(root, 'docs', name), content)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const inputTimings: { file: string; bytes: number; samples: number[]; p95Ms: number }[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const mode = () => shell().getByLabel('Markdown view', { exact: true })
  const read = (name: string) => readFile(join(root, 'docs', name), 'utf8')
  const lifetime = () => page.evaluate(() => (window as unknown as { __roveEmbedLifetime(): { workers: number; technicalObservers: number; referenceObservers: number } }).__roveEmbedLifetime())
  const choose = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    await mode().selectOption('live'); await mode().focus()
  }
  const autoSave = async (enabled: boolean) => {
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const panel = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await panel.getByLabel('Automatically save workspace files', { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(panel).toContainText('Editor preferences applied.')
    await panel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
  }
  const pixels = async (preview: Locator, channel: number) => {
    await preview.scrollIntoViewIfNeeded(); const canvas = preview.locator('[data-ready=true] canvas'); await expect(canvas).toBeVisible()
    await expect.poll(() => canvas.evaluate((node, channel) => { const canvas = node as HTMLCanvasElement; return canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[channel]! }, channel)).toBeGreaterThan(180)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1100, 960)))
    await page.evaluate(() => {
      const WorkerBase = window.Worker, ObserverBase = window.ResizeObserver, workers = new Set<Worker>(), observed = new Set<ResizeObserver>(), references = new Set<ResizeObserver>()
      window.Worker = class extends WorkerBase {
        constructor(url: string | URL, options?: WorkerOptions) { super(url, options); if (options?.name === 'dsh-pdf') workers.add(this) }
        terminate() { workers.delete(this); super.terminate() }
      }
      window.ResizeObserver = class extends ObserverBase {
        observe(target: Element, options?: ResizeObserverOptions) { super.observe(target, options); if (target.classList.contains('rove-markdown-technical')) observed.add(this); if (target.classList.contains('rove-markdown-reference')) references.add(this) }
        disconnect() { observed.delete(this); references.delete(this); super.disconnect() }
      }
      Object.defineProperty(window, '__roveEmbedLifetime', { value: () => ({ workers: workers.size, technicalObservers: observed.size, referenceObservers: references.size }) })
    })
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (first) await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    first = false
  }
  try {
    await launch()
    const clip = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 96; canvas.height = 64
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks: BlobPart[] = []
      const done = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks)) })
      recorder.start(); const timer = setInterval(() => { context.fillStyle = '#ee1111'; context.fillRect(0, 0, 96, 64) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1400)); clearInterval(timer); recorder.stop(); const result = await done; stream.getTracks().forEach(track => track.stop())
      return btoa(String.fromCharCode(...new Uint8Array(await result.arrayBuffer())))
    })
    await writeFile(join(root, 'media/clip.webm'), Buffer.from(clip, 'base64'))
    await choose('images.md')
    const pictures = () => shell().locator('[data-markdown-embed=image] img')
    await expect(pictures()).toHaveCount(2)
    await expect.poll(() => pictures().first().evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)
    await expect(pictures().first()).toHaveAttribute('alt', 'Wrapped\ncaption')
    await expect(pictures().nth(1)).toHaveAttribute('alt', 'Quoted\nimage')
    await expect(text()).toContainText('Before'); await expect(text()).toContainText('after.')
    expect(await read('images.md')).toBe(images)
    await page.screenshot({ path: join(artifacts, '01-multiline-images-dark.png') })
    const firstPicture = shell().locator('[data-markdown-embed=image]').first(); await firstPicture.hover()
    await firstPicture.getByRole('button', { name: 'Edit image source', exact: true }).click()
    await expect(text()).toBeFocused(); await expect(text()).toContainText('![Wrapped'); await expect(text()).toContainText('../media/green.svg')
    await expect(pictures()).toHaveCount(1)
    await text().press('Control+End'); await page.keyboard.insertText('Written locally.')
    await expect.poll(() => read('images.md')).toBe(images + 'Written locally.')
    await text().press('Control+z'); await expect.poll(() => read('images.md')).toBe(images)
    await mode().focus(); await expect(pictures()).toHaveCount(2)
    await mode().selectOption('source'); await expect(pictures()).toHaveCount(0); await mode().selectOption('live'); await mode().focus(); await expect(pictures()).toHaveCount(2)
    await autoSave(false); await text().press('Control+End'); await page.keyboard.insertText('Manual draft.')
    await expect(shell()).toContainText('Unsaved changes'); await expect(shell()).toContainText('Draft kept on this device.')
    await mode().selectOption('source'); await mode().selectOption('live'); await mode().focus()
    // Cover both the debounce and maximum save deadline while the preference is off.
    await page.waitForTimeout(2200); expect(await read('images.md')).toBe(images)
    await text().press('Control+s'); await expect.poll(() => read('images.md')).toBe(images + 'Manual draft.')
    await text().press('Control+z'); await text().press('Control+s'); await expect.poll(() => read('images.md')).toBe(images)
    await autoSave(true)
    await choose('metadata.md')
    await expect(text().getByRole('button', { name: 'Document properties', exact: true })).toBeVisible()
    // New notes now open at their body. Enter the header to retain the original
    // oversized-metadata exclusion check against its explicitly exposed source.
    await text().press('Control+Home'); await expect(text()).toContainText('![Hidden')
    await expect(shell().locator('[data-markdown-embed]')).toHaveCount(0)
    await text().press('Control+End')
    await expect(text().locator('.cm-line').filter({ hasText: /^End\.$/ })).toBeInViewport()
    await expect(shell().locator('[data-markdown-embed=image] img')).toHaveAttribute('alt', 'Visible\ncaption')
    await expect.poll(() => shell().locator('[data-markdown-embed=image] img').evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)
    await expect(text().locator('.cm-line').filter({ hasText: /^End\.$/ })).toBeInViewport()
    await expect(shell().locator('[data-markdown-embed]')).toHaveCount(1); expect(await read('metadata.md')).toBe(metadata)
    await choose('media.md')
    const audio = shell().locator('[data-markdown-embed=audio] audio'), video = shell().locator('[data-markdown-embed=video] video')
    await expect(audio).toBeVisible(); await expect.poll(() => audio.evaluate((node: HTMLAudioElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    await audio.evaluate((node: HTMLAudioElement) => { node.muted = true; node.loop = true })
    await audio.click({ position: { x: 28, y: 25 } }); await expect.poll(() => audio.evaluate((node: HTMLAudioElement) => node.currentTime)).toBeGreaterThan(0.15)
    const retainedAudio = (await audio.elementHandle())!
    await video.scrollIntoViewIfNeeded(); await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(2)
    await video.evaluate((node: HTMLVideoElement) => { node.muted = true; node.loop = true })
    await video.click({ position: { x: 28, y: (await video.boundingBox())!.height - 52 } }); await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0.15)
    await video.evaluate((node: HTMLVideoElement) => node.pause())
    await pixels(shell().locator('[data-inline-pdf]'), 2)
    await text().press('Control+Home'); await page.keyboard.insertText('Prelude\n\n'); await mode().focus()
    await expect.poll(() => read('media.md')).toBe('Prelude\n\n' + media)
    expect(await retainedAudio.evaluate(node => node.isConnected && !(node as HTMLAudioElement).paused)).toBe(true)
    await expect(audio).toBeVisible(); expect(await audio.evaluate((node, original) => node === original, retainedAudio)).toBe(true)
    const scroll = shell().locator('.cm-scroller'); await scroll.evaluate(node => { node.scrollTop = node.scrollHeight })
    const before = await retainedAudio.evaluate(node => (node as HTMLAudioElement).currentTime)
    await expect.poll(() => retainedAudio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(before + 0.15)
    await expect.poll(async () => (await lifetime()).workers).toBe(0)
    await text().press('Control+End'); await text().press('ArrowUp'); await text().press('Home'); await text().press('Shift+End'); await page.keyboard.insertText('[voice]: ../media/replacement.wav "Replacement"')
    await expect.poll(() => retainedAudio.evaluate(node => node.getAttribute('src'))).toBe(null)
    await text().press('Control+z'); await expect.poll(() => read('media.md')).toBe('Prelude\n\n' + media)
    await text().press('Control+z'); await expect.poll(() => read('media.md')).toBe(media)
    for (const [name, original] of [['media.md', media], ['dense.md', dense]]) {
      await choose(name!)
      await text().press('Control+End'); await mode().focus()
      if (name === 'dense.md') await expect(shell().getByRole('img', { name: 'Dense 299\ncaption', exact: true })).toBeVisible()
      await text().press('Control+Home'); await text().press('End')
      const input = 'abcdefghijklmnopqrst'
      await text().evaluate(node => {
        const timings: number[] = []
        Object.defineProperty(window, '__roveInputTimings', { value: timings, configurable: true })
        const beforeInput = () => {
          const start = performance.now()
          requestAnimationFrame(() => requestAnimationFrame(() => timings.push(performance.now() - start)))
        }
        node.addEventListener('beforeinput', beforeInput, true)
        Object.defineProperty(window, '__roveStopInputTiming', { value: () => node.removeEventListener('beforeinput', beforeInput, true), configurable: true })
      })
      await page.keyboard.type(input, { delay: 30 })
      await expect.poll(() => page.evaluate(() => (window as unknown as { __roveInputTimings: number[] }).__roveInputTimings.length)).toBe(input.length)
      const samples = await page.evaluate(() => {
        const timed = window as unknown as { __roveInputTimings: number[]; __roveStopInputTiming(): void }
        timed.__roveStopInputTiming(); return timed.__roveInputTimings
      })
      const p95Ms = [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1]!
      inputTimings.push({ file: name!, bytes: Buffer.byteLength(original!), samples, p95Ms })
      expect(p95Ms).toBeLessThan(150)
      await expect.poll(() => read(name!)).toBe(original!.replace('\n', input + '\n'))
      await text().press('Shift+Home'); await page.keyboard.insertText(original!.split('\n')[0]!)
      await expect.poll(() => read(name!)).toBe(original)
    }
    await choose('metadata.md')
    await expect(text().locator('.cm-line').filter({ hasText: /^End\.$/ })).toBeInViewport()
    await expect(shell().locator('[data-markdown-embed=image] img')).toHaveAttribute('alt', 'Visible\ncaption')
    expect(await read('metadata.md')).toBe(metadata)
    await choose('reading.md'); await text().press('Control+Home'); await mode().focus()
    await shell().locator('.cm-scroller').evaluate(node => { node.scrollTop = node.scrollHeight * 0.6 })
    const visibleParagraph = () => shell().locator('.cm-scroller').evaluate(node => {
      const bounds = node.getBoundingClientRect()
      const line = [...node.querySelectorAll('.cm-line')].find(line => /^Reading paragraph \d+:/.test(line.textContent ?? '') && line.getBoundingClientRect().top >= bounds.top && line.getBoundingClientRect().bottom <= bounds.bottom)
      return line ? { text: line.textContent!, top: line.getBoundingClientRect().top } : null
    })
    await expect.poll(visibleParagraph).not.toBe(null)
    const passage = (await visibleParagraph())!
    await choose('metadata.md'); await expect(text().locator('.cm-line').filter({ hasText: /^End\.$/ })).toBeInViewport()
    await choose('reading.md')
    const returned = text().locator('.cm-line').filter({ hasText: passage.text })
    await expect(returned).toBeInViewport()
    await expect.poll(async () => Math.abs((await returned.boundingBox())!.y - passage.top)).toBeLessThan(30)
    expect(await read('reading.md')).toBe(reading)
    await choose('linked.md'); const reference = () => shell().locator('[data-markdown-reference]')
    await expect(reference()).toContainText('Original section.'); await expect(reference()).not.toContainText('Outside the section.')
    await writeFile(join(root, 'docs/target.md'), target.replace('Original section.', 'Updated section.'))
    await expect(reference()).toContainText('Updated section.'); expect(await read('linked.md')).toBe(linked)
    await reference().getByRole('button', { name: 'Edit embed source', exact: true }).click()
    await expect(reference()).toHaveCount(0); await expect(text()).toContainText('![Guide')
    await text().press('Control+End'); await mode().focus(); await expect(reference()).toContainText('Updated section.')
    await choose('cleanup.md'); await pixels(reference().locator('[data-inline-pdf]'), 0)
    await expect(shell().locator('[data-markdown-technical=math] .katex')).toBeVisible()
    await expect.poll(async () => (await lifetime()).technicalObservers).toBe(1)
    const referenceDom = (await reference().elementHandle())!
    for (let i = 0; i < 3; i++) { await text().press('Control+Home'); await text().press('Control+End'); await mode().focus() }
    expect(await referenceDom.evaluate(node => node.isConnected)).toBe(true)
    await mode().selectOption('source'); await expect.poll(lifetime).toEqual({ workers: 0, technicalObservers: 0, referenceObservers: 0 })
    await mode().selectOption('live'); await mode().focus(); await pixels(reference().locator('[data-inline-pdf]'), 0)
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect.poll(lifetime).toEqual({ workers: 0, technicalObservers: 0, referenceObservers: 0 })
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await mode().focus(); await pixels(reference().locator('[data-inline-pdf]'), 0)
    await app!.close(); app = undefined; await launch(); await choose('cleanup.md'); await pixels(reference().locator('[data-inline-pdf]'), 0)
    await expect(shell().locator('[data-markdown-technical=math] .katex')).toBeVisible()
    expect(await read('cleanup.md')).toBe(cleanup); expect(await read('media.md')).toBe(media); expect(await readFile(join(root, asset))).toEqual(pdf)
    await page.screenshot({ path: join(artifacts, '02-multiline-reference-and-formula.png') })
    await choose('images.md'); const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    const narrow = page.getByRole('region', { name: zh['Text editor'], exact: true })
    const translated = narrow.locator('[data-markdown-embed=image] img').first(); await expect(translated).toBeVisible()
    await expect.poll(() => translated.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)
    const rect = (await translated.boundingBox())!; expect(rect.x).toBeGreaterThanOrEqual(0); expect(rect.x + rect.width).toBeLessThanOrEqual(520)
    await translated.hover(); await expect(narrow.getByRole('button', { name: zh['Edit image source'], exact: true }).first()).toBeVisible()
    expect(await narrow.locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-multiline-chinese-light.png') })
    await page.getByRole('button', { name: zh['Maximize pane'], exact: true }).last().click()
    await expect(narrow.locator('[data-markdown-embed=image] img')).toHaveCount(2)
    expect(await narrow.locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '04-multiline-chinese-light-maximized.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ exactFiles: true, manualSaveAndUndo: true, oversizedMetadataRetained: true, independentSourcePositions: true, multilineContainers: true, localPlayback: true, pdfPixels: true, offscreenPlayback: true, definitionChangeStopsPlayback: true, equalWidgetDomRetained: true, actualWorkerAndObserverCleanup: true, moduleAndAppRestart: true, chineseLight: true, narrowWidth: rect.width, inputTimings, errors, consoleErrors }, null, 2))
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
