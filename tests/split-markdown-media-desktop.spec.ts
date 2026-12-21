import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { markdownWebSource } from '../packages/editor/src/shared/markdown-web.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('split Markdown keeps independent players and PDF controls through presentation and pane removal', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-split-media-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'media')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md')
  const body = '# Retained players\n\n| Video | Words | Pages |\n| --- | --- | --- |\n| ![Video](media/clip.webm) | Original words | ![Pages](media/pages.pdf#page=1) |\n\n'
    + markdownWebSource({ href: 'https://vimeo.com/12345', title: 'Retained player', description: '', siteName: 'Vimeo', display: 'embed' }) + '\n\nTail.\n'
  const original = '\ufeff' + body.replaceAll('\n', '\r\n')
  await writeFile(join(root, 'media/pages.pdf'), pdfFixture())
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, language: 'en' | 'zh' = 'en', frames = 0
  const errors: string[] = [], consoleErrors: string[] = [], stages: unknown[] = [], mediaRequests: string[] = []
  const t = (key: keyof typeof en) => language === 'zh' ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const pane = (slot: number) => page.locator(`[data-source-pane][data-document-pane="${slot}"]`)
  const text = (slot: number) => pane(slot).locator('.cm-content').first()
  const card = (slot: number) => pane(slot).locator('[data-markdown-web-card=embed]')
  const pdf = (slot: number) => pane(slot).locator('[data-inline-pdf]')
  const field = (slot: number) => pdf(slot).locator('input[type=number]')
  const frame = (slot: number) => card(slot).frameLocator('iframe')
  const mode = (slot: number, value: string) => pane(slot).getByLabel(t('Markdown view'), { exact: true }).selectOption(value)
  const appearance = async (locale: 'en' | 'zh', theme: 'light' | 'dark', size: number, width: number) => {
    const saved = JSON.parse(await readFile(settings, 'utf8')), namespace = Object.keys(saved).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(namespace).toBeTruthy()
    saved[namespace] = { ...saved[namespace], documentFontSize: size, documentWidth: width, documentFontFamily: size === 18 ? 'Georgia, serif' : 'system-ui, sans-serif' }
    saved.locale = { preference: locale }; saved['ui-theme'] = { preference: theme }; await writeFile(settings, JSON.stringify(saved))
    await expect(page.locator('html')).toHaveAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en')
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme)
    await expect(page.locator('[data-source-pane]').first().locator('.cm-content').first()).toHaveCSS('font-size', `${size}px`); language = locale
  }
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('request', request => { if (request.url().startsWith('blob:')) mediaRequests.push(request.url()) })
    await app.context().route('https://player.vimeo.com/video/**', async route => {
      frames++
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="background:#182b2d;color:#fff;font:16px sans-serif"><button id="play">Play fixture</button><output id="clock">0</output><script>let tick=0,playing=false;document.querySelector("button").onclick=()=>playing=!playing;setInterval(()=>{if(playing)document.querySelector("output").textContent=String(++tick)},50);addEventListener("message",e=>{if(e.data?.method==="ping")parent.postMessage({event:"ready"},"*")})</script></body>' })
    })
    await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1500, 1200)); await waitForNativeStartup(page)
    const video = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 96; canvas.height = 64
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks: BlobPart[] = []
      const stopped = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); let index = 0
      const timer = setInterval(() => { context.fillStyle = ++index % 2 ? '#34bb98' : '#3477bb'; context.fillRect(0, 0, 96, 64) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1600)); clearInterval(timer); recorder.stop()
      const result = await stopped; stream.getTracks().forEach(track => track.stop()); return [...new Uint8Array(await result.arrayBuffer())]
    })
    await writeFile(join(root, 'media/clip.webm'), Buffer.from(video))
    await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click(); await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: t('Enable'), exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (!await shell().isVisible()) {
      const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
      await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click()
    }
    await openSourceFile(page, 'writing.md')
    await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Editor settings'), exact: true }).click()
    const preferences = shell().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Font size'), { exact: true }).fill('17')
    await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click(); await expect(preferences).toContainText('Editor preferences applied.')
    await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    // Start the original pane before splitting: opening a peer is presentation,
    // not permission to replace the existing player or reader.
    const play = async (slot: number) => {
      await text(slot).press('Control+End')
      await expect(pdf(slot).locator('[data-ready=true] canvas')).toHaveCount(1)
      await expect.poll(() => pane(slot).locator('video').evaluate(node => (node as HTMLVideoElement).readyState)).toBeGreaterThan(1)
      await card(slot).getByRole('button', { name: t('Load embedded content'), exact: true }).click()
      await expect(card(slot).getByRole('status')).toHaveCount(0)
      await frame(slot).getByRole('button', { name: 'Play fixture', exact: true }).click()
      await expect.poll(async () => Number(await frame(slot).locator('#clock').textContent())).toBeGreaterThan(1)
      await pane(slot).locator('video').evaluate(async node => { const video = node as HTMLVideoElement; video.muted = true; video.loop = true; await video.play() })
    }
    const capture = (slot: number) => pane(slot).evaluateHandle(element => {
      const video = element.querySelector('video')!, iframe = element.querySelector('iframe')!, pdf = element.querySelector('[data-inline-pdf]')!
      const events = { metadata: 0, emptied: 0, time: 0 }
      video.addEventListener('loadedmetadata', () => events.metadata++); video.addEventListener('emptied', () => events.emptied++); video.addEventListener('timeupdate', () => events.time++)
      return { video, iframe, pdf, input: pdf.querySelector('input')!, events, source: video.src, frameSource: iframe.src, window: iframe.contentWindow }
    })
    await play(0)
    const left = await capture(0)
    await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Open in other pane'), exact: true }).click()
    await expect(page.locator('[data-source-pane]')).toHaveCount(2)
    expect(await left.evaluate(state => state.video.isConnected && !state.video.paused && state.iframe.isConnected && state.pdf.isConnected)).toBe(true)
    expect(frames).toBe(1)
    await play(1); await pdf(1).getByRole('button', { name: t('Next PDF page'), exact: true }).click()
    await expect(pdf(1).locator('[data-ready=true] canvas')).toHaveAttribute('aria-label', 'Pages · 2')
    const right = await capture(1), held = [left, right]
    const input = pane(0).locator('[data-row="2"][data-column="1"] textarea')
    await pane(0).locator('[data-row="2"][data-column="1"] .rove-markdown-cell-preview').focus()
    await expect(input).toBeFocused(); await input.press('End'); await page.keyboard.type(' edited')
    const edited = original.replace('Original words', 'Original words edited')
    await expect.poll(() => readFile(path, 'utf8')).toBe(edited)
    // Keep an uncommitted destination in the inactive reader while changing
    // presentation. Its rendered page must remain independent of both fields.
    await field(1).fill('1')
    const canvases = await page.locator('[data-inline-pdf] canvas').evaluateAll(nodes => nodes.map(node => { node.setAttribute('data-continuity', crypto.randomUUID()); return node.getAttribute('data-continuity') }))
    const beforeRequests = [...mediaRequests], clocks = [0, 0], ticks = [0, 0]
    for (const [locale, theme, size, width] of [['zh', 'dark', 17, 780], ['en', 'light', 18, 710], ['zh', 'dark', 16, 850]] as const) {
      await appearance(locale, theme, size, width)
      for (const slot of [0, 1]) {
        await expect.poll(async () => Number(await frame(slot).locator('#clock').textContent())).toBeGreaterThan(clocks[slot]!)
        clocks[slot] = Number(await frame(slot).locator('#clock').textContent())
        await expect.poll(() => held[slot]!.evaluate(state => state.events.time)).toBeGreaterThan(ticks[slot]!)
        ticks[slot] = await held[slot]!.evaluate(state => state.events.time)
        const state = await held[slot]!.evaluate(value => ({ connected: value.video.isConnected && value.iframe.isConnected && value.pdf.isConnected && value.input.isConnected,
          playing: !value.video.paused, source: value.video.src === value.source, frame: value.iframe.contentWindow === value.window && value.iframe.src === value.frameSource,
          input: value.input.value, focused: document.activeElement === value.input, events: { ...value.events } }))
        stages.push({ locale, theme, size, width, slot, ...state })
        expect(state).toMatchObject({ connected: true, playing: true, source: true, frame: true, input: '1', focused: slot === 1, events: { metadata: 0, emptied: 0 } })
        await expect(field(slot)).toHaveAttribute('aria-label', t('PDF page'))
        await expect(card(slot).getByRole('button', { name: t('Unload embedded content'), exact: true })).toBeVisible()
        await expect(pdf(slot).locator('[data-ready=true] canvas')).toHaveAttribute('aria-label', 'Pages · ' + (slot + 1))
      }
      expect(await page.locator('[data-inline-pdf] canvas').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-continuity')))).toEqual(canvases)
      expect(frames).toBe(2); expect(mediaRequests).toEqual(beforeRequests); expect(await readFile(path, 'utf8')).toBe(edited)
    }
    await page.screenshot({ path: join(evidence, '01-split-independent-media.png') })
    await field(1).press('Enter'); await expect(pdf(1).locator('[data-ready=true] canvas')).toHaveAttribute('aria-label', 'Pages · 1')
    await pdf(1).getByRole('button', { name: t('Next PDF page'), exact: true }).click()
    await expect(pdf(1).locator('[data-ready=true] canvas')).toHaveAttribute('aria-label', 'Pages · 2')
    await expect(field(0)).toHaveValue('1')
    await pane(0).locator('[data-row="2"][data-column="1"] .rove-markdown-cell-preview').click(); await expect(input).toBeFocused(); await input.press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(original)
    await input.press('Control+Shift+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(edited)
    // Disposal is per pane: raw source stops only the selected pane's resources.
    await mode(0, 'source')
    await expect(pane(0).locator('video, iframe, [data-inline-pdf]')).toHaveCount(0)
    expect(await left.evaluate(state => !state.video.isConnected && state.video.paused && !state.video.getAttribute('src') && !state.iframe.isConnected)).toBe(true)
    expect(await right.evaluate(state => state.video.isConnected && !state.video.paused && state.iframe.isConnected && state.pdf.isConnected)).toBe(true)
    await mode(0, 'live'); await text(0).press('Control+End')
    await expect(pane(0).locator('video')).toHaveCount(1)
    await expect(card(0).getByRole('button', { name: t('Load embedded content'), exact: true })).toBeVisible()
    expect(frames).toBe(2); await expect(field(0)).toHaveValue('1'); await expect(field(1)).toHaveValue('2')
    await pane(0).getByRole('button', { name: t('Close editor pane'), exact: true }).click()
    await expect(pane(0)).toHaveCount(0)
    expect(await right.evaluate(state => state.video.isConnected && !state.video.paused && state.iframe.isConnected && state.pdf.isConnected)).toBe(true)
    await expect.poll(async () => Number(await frame(1).locator('#clock').textContent())).toBeGreaterThan(clocks[1]!)
    await expect(field(1)).toHaveValue('2'); expect(frames).toBe(2)
    await appearance('en', 'light', 18, 710)
    await page.screenshot({ path: join(evidence, '02-surviving-reader.png') })
    await mode(1, 'source'); await text(1).press('Control+a'); await text(1).press('Control+c')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(edited)
    expect(await readFile(path, 'utf8')).toBe(edited)
    expect(await right.evaluate(state => state.video.paused && !state.video.getAttribute('src') && !state.iframe.isConnected)).toBe(true)
    await left.dispose(); await right.dispose(); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, stages, frames, mediaRequests, errors, original, edited }, null, 2))
  } finally {
    if (page) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, consoleErrors, stages, frames, mediaRequests }, null, 2))
  }
})
