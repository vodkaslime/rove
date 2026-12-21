import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { markdownWebSource } from '../packages/editor/src/shared/markdown-web.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} Markdown keeps local video and an explicitly loaded web player through localization`, async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-player-localization-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'media')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md')
  const body = '# Retained players\n\n| Video | Words |\n| --- | --- |\n| ![Video](media/clip.webm) | Original words |\n\n'
    + markdownWebSource({ href: 'https://vimeo.com/12345', title: 'Retained player', description: '', siteName: 'Vimeo', display: 'embed' }) + '\n\nTail.\n'
  const original = scope === 'primary' ? '\ufeff' + body.replaceAll('\n', '\r\n') : '# Original document\n\nOriginal paragraph.\n\nTail.\n'
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, language: 'en' | 'zh' = 'en', frames = 0
  const errors: string[] = [], consoleErrors: string[] = [], stages: unknown[] = [], mediaRequests: string[] = []
  const t = (key: keyof typeof en) => language === 'zh' ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'primary' ? page.locator('[data-source-pane]').first() : page.locator('[data-markdown-suggestion-editor]')
  const text = () => owner().locator('.cm-content').first()
  const mode = () => owner().getByLabel(t(scope === 'primary' ? 'Markdown view' : 'Suggested Markdown view'), { exact: true })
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
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true })
      await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape'); await page.keyboard.press('Control+Alt+m')
      await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await mode().selectOption('source'); await text().fill(body); await mode().selectOption('live')
    }
    await text().press('Control+End'); await expect(owner().locator('video')).toHaveCount(1)
    await expect.poll(() => owner().locator('video').evaluate(node => (node as HTMLVideoElement).readyState)).toBeGreaterThan(1)
    const card = owner().locator('[data-markdown-web-card=embed]')
    expect(frames).toBe(0); await card.getByRole('button', { name: t('Load embedded content'), exact: true }).click()
    await expect(card.getByRole('status')).toHaveCount(0); const frame = card.frameLocator('iframe')
    await frame.getByRole('button', { name: 'Play fixture', exact: true }).click()
    await expect.poll(async () => Number(await frame.locator('#clock').textContent())).toBeGreaterThan(1)
    await owner().locator('video').evaluate(async node => { const video = node as HTMLVideoElement; video.muted = true; video.loop = true; await video.play() })
    const input = owner().locator('[data-row="2"][data-column="1"] textarea')
    await owner().locator('[data-row="2"][data-column="1"] .rove-markdown-cell-preview').focus(); await expect(input).toBeFocused()
    await input.press('End'); await page.keyboard.type(' edited')
    const edited = scope === 'primary' ? original.replace('Original words', 'Original words edited') : original
    await expect.poll(() => readFile(path, 'utf8')).toBe(edited)
    const retained = await owner().evaluateHandle(element => {
      const video = element.querySelector('video')!, iframe = element.querySelector('iframe')!, input = element.querySelector<HTMLTextAreaElement>('[data-row="2"][data-column="1"] textarea')!
      const events = { metadata: 0, emptied: 0, time: 0 }
      video.addEventListener('loadedmetadata', () => events.metadata++); video.addEventListener('emptied', () => events.emptied++); video.addEventListener('timeupdate', () => events.time++)
      return { video, iframe, input, events, source: video.src, frameSource: iframe.src, window: iframe.contentWindow }
    })
    const beforeRequests = [...mediaRequests]; let lastClock = Number(await frame.locator('#clock').textContent()), lastVideoTick = 0
    for (const [locale, theme, size, width] of [['zh', 'dark', 17, 780], ['en', 'light', 18, 710], ['zh', 'dark', 16, 850]] as const) {
      await appearance(locale, theme, size, width)
      await expect.poll(async () => Number(await frame.locator('#clock').textContent())).toBeGreaterThan(lastClock)
      lastClock = Number(await frame.locator('#clock').textContent())
      await expect.poll(() => retained.evaluate(state => state.events.time)).toBeGreaterThan(lastVideoTick)
      lastVideoTick = await retained.evaluate(state => state.events.time)
      const status = await retained.evaluate(state => ({ connected: state.video.isConnected && state.iframe.isConnected && state.input.isConnected,
        playing: !state.video.paused, source: state.video.src === state.source, frame: state.iframe.contentWindow === state.window && state.iframe.src === state.frameSource,
        focused: document.activeElement === state.input, value: state.input.value, caret: state.input.selectionStart, events: { ...state.events } }))
      stages.push({ locale, theme, size, width, frames, clock: lastClock, ...status })
      expect(status).toMatchObject({ connected: true, playing: true, source: true, frame: true, focused: true, value: 'Original words edited', caret: 'Original words edited'.length, events: { metadata: 0, emptied: 0 } })
      expect(frames).toBe(1); expect(mediaRequests).toEqual(beforeRequests)
      await expect(card.getByRole('button', { name: t('Unload embedded content'), exact: true })).toBeVisible()
      await expect(card.getByRole('button', { name: t('Edit link card'), exact: true })).toBeVisible()
      expect(await readFile(path, 'utf8')).toBe(edited)
    }
    await input.press('Control+z'); await expect(input).toHaveValue('Original words'); await expect.poll(() => readFile(path, 'utf8')).toBe(original)
    await input.press('Control+Shift+z'); await expect(input).toHaveValue('Original words edited')
    await page.screenshot({ path: join(evidence, `${scope}-retained-players.png`) })
    await card.getByRole('button', { name: t('Unload embedded content'), exact: true }).click(); await expect(card.locator('iframe')).toHaveCount(0)
    expect(await retained.evaluate(state => !state.iframe.isConnected && state.video.isConnected && !state.video.paused)).toBe(true)
    await card.getByRole('button', { name: t('Load embedded content'), exact: true }).click(); await expect(card.getByRole('status')).toHaveCount(0); expect(frames).toBe(2)
    await mode().selectOption('source')
    expect(await retained.evaluate(state => state.video.paused && !state.video.getAttribute('src'))).toBe(true); await expect(owner().locator('iframe')).toHaveCount(0)
    // Copy actual source through the original editor. DOM text includes the
    // maintained special-character marker in place of an invisible BOM.
    await text().press('Control+a'); await text().press('Control+c')
    await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toBe((scope === 'primary' ? original : body).replace('Original words', 'Original words edited'))
    await mode().selectOption('live'); await text().press('Control+End'); await expect(owner().locator('video')).toHaveCount(1)
    await expect(card.getByRole('button', { name: t('Load embedded content'), exact: true })).toBeVisible(); expect(frames).toBe(2)
    expect(await owner().locator('video').evaluate(node => (node as HTMLVideoElement).paused)).toBe(true)
    expect(await readFile(path, 'utf8')).toBe(edited); await retained.dispose(); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, stages, frames, mediaRequests, errors, sourceRetained: true, historyRetained: true }, null, 2))
  } finally {
    if (page) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, consoleErrors, stages, frames, mediaRequests }, null, 2))
  }
})
