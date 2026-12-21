import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { webImageServer } from './fixtures/web-image-server.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { markdownMediaResources, markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} remote Markdown images retain exact source and become durable offline attachments`, async () => {
  test.setTimeout(180000)
  const server = await webImageServer(), root = await mkdtemp(join(tmpdir(), 'rove-remote-image-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence]) await mkdir(directory, { recursive: true })
  const href = 'http://images.example/picture.png'
  const body = '## Imported images\n\n![First|160x80][shared]\n\n| Image | Neighbor |\n| --- | --- |\n| ![Cell](' + href + ') | **Keep** |\n\n[shared]: ' + href + ' "Shared caption"\n'
  const original = '\ufeff# Imported note\r\n\nOriginal paragraph.\r\n\n' + (scope === 'primary' ? body.replaceAll('\n', '\r\n') : '') + '\nRetained tail.\n'
  const path = join(root, 'writing.md'), settings = join(profile, 'settings.json'), digest = createHash('sha256').update(server.bytes).digest('hex'), assetPath = 'Notes/assets/' + digest + '/picture.png'
  const blocker = join(root, 'Notes/assets', digest)
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '', HTTP_PROXY: server.proxy, HTTPS_PROXY: server.proxy, NO_PROXY: 'localhost,127.0.0.1', http_proxy: server.proxy, https_proxy: server.proxy, no_proxy: 'localhost,127.0.0.1', ALL_PROXY: '', all_proxy: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], browserRequests: string[] = [], phases: unknown[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'private' ? comments().locator('[data-markdown-suggestion-editor]') : shell().locator('[data-source-pane]').first()
  const text = () => owner().locator('.cm-content').first()
  const images = () => owner().locator('.rove-markdown-image')
  const form = () => page.getByRole('dialog', { name: t('Image details'), exact: true })
  const mode = (value: string) => owner().getByLabel(t(scope === 'primary' ? 'Markdown view' : 'Suggested Markdown view'), { exact: true }).selectOption(value)
  const showComments = async () => { if (!await comments().isVisible()) { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() } }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message))
    await page.route('http://images.example/**', route => { browserRequests.push(route.request().url()); return route.abort() })
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    const modules = page.getByRole('button', { name: t('Modules'), exact: true })
    if (await modules.getAttribute('aria-expanded') !== 'true') await modules.click()
    await expect(page.getByRole('region', { name: t('Workspace modules'), exact: true })).toBeVisible()
    await page.getByRole('navigation', { name: t('Choose a module'), exact: true }).getByRole('button').filter({ has: page.getByText(t('Text editor'), { exact: true }) }).click()
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: t('Pane actions for {value}').replace('{value}', t('Text editor')), exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1100, 900) })
    if (first) {
      const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
      if (await rich.isVisible()) { await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click() }
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  const draft = () => page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.'))) {
      const value = JSON.parse(localStorage.getItem(key)!)
      for (const buffer of [value, ...value.others ?? []]) if (buffer.path === 'writing.md') return buffer
    }
    throw new Error('The original source owner is unavailable.')
  })
  const snapshot = async (): Promise<string> => scope === 'primary' ? readFile(path, 'utf8') : String((await draft()).commentDrafts['0'].replacement)
  const receipts = async () => { const value = await draft(); return (scope === 'primary' ? value.attachments : value.commentDrafts['0'].attachments) ?? [] }
  const details = async (index: number) => { await images().nth(index).hover(); await images().nth(index).getByRole('button', { name: t('Image details'), exact: true }).click(); await expect(form()).toBeVisible() }
  const download = async () => {
    await form().getByRole('button', { name: t('Download image'), exact: true }).click(); await pixels(form().locator('img'))
    await expect(form().locator('details')).not.toHaveAttribute('open')
    await expect(form().getByRole('button', { name: t('Apply image details'), exact: true })).toBeInViewport()
  }
  const apply = async () => { await form().getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(form()).toHaveCount(0) }
  const pixels = async (image: Locator) => {
    await expect(image).toHaveJSProperty('naturalWidth', 160)
    await expect.poll(() => image.evaluate(node => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const context = canvas.getContext('2d')!; context.drawImage(node as HTMLImageElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]
    })).toEqual([30, 90, 220, 255])
  }
  const interrupt = async (name: string) => {
    if (!app) return
    const instance = app; app = undefined
    const child = instance.process(), pid = child.pid!, owned = new Set([pid])
    if (child.exitCode !== null || child.signalCode !== null) return
    const table = (await promisify(execFile)('ps', ['-eo', 'pid=,ppid='])).stdout.trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
    for (let size = -1; size !== owned.size;) { size = owned.size; for (const [id, parent] of table) if (owned.has(parent!)) owned.add(id!) }
    const closed = new Promise<void>(resolve => child.once('exit', () => resolve()))
    child.kill('SIGKILL')
    for (const id of owned) if (id !== pid) { try { process.kill(id, 'SIGKILL') } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error } }
    await closed
    await writeFile(join(evidence, name + '.json'), JSON.stringify({ pid, owned: [...owned], signal: child.signalCode }, null, 2))
  }
  try {
    await launch()
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await mode('source'); await text().fill(body); await mode('live')
    }
    await text().press('Control+Home'); await expect(images()).toHaveCount(2)
    await expect(images().locator('img')).toHaveCount(0); expect(server.requests).toEqual([]); expect(browserRequests).toEqual([])
    const baseline = await snapshot()
    await page.screenshot({ path: join(evidence, '01-remote-images.png') })
    await details(0); await expect(form().getByRole('textbox', { name: t('Image URL'), exact: true })).toHaveValue(href)
    await form().getByRole('textbox', { name: t('Alternative text'), exact: true }).fill('Updated description')
    await apply(); await expect.poll(async () => markdownMediaResources('writing.md', await snapshot())[0]?.alt).toBe('Updated description')
    expect(server.requests).toEqual([]); await text().press('Control+z'); await expect.poll(snapshot).toBe(baseline)
    await details(0); await download(); expect(await snapshot()).toBe(baseline)
    expect(await readFile(join(root, assetPath)).catch(() => null)).toBeNull()
    await page.screenshot({ path: join(evidence, '02-downloaded-preview.png') })
    await form().getByRole('button', { name: t('Cancel'), exact: true }).click(); expect(await snapshot()).toBe(baseline)
    await details(0); await download()
    await mkdir(join(root, 'Notes/assets'), { recursive: true }); await writeFile(blocker, 'Fixture import obstruction.')
    await apply(); await expect.poll(async () => !!(await receipts())[0]?.error).toBe(true)
    expect(await snapshot()).toBe(baseline)
    const failed = await receipts(); expect(failed[0].image.previous).toEqual({ href, title: 'Shared caption' }); expect(failed[0].ref.attachmentId).toBe('sha256:' + digest)
    phases.push({ stage: 'failed', source: baseline, receipts: failed })
    const count = server.requests.length
    await interrupt('interrupted-import'); await launch(); if (scope === 'private') await showComments()
    await expect.poll(async () => !!(await receipts())[0]?.error).toBe(true); expect(await snapshot()).toBe(baseline)
    await rm(blocker)
    if (scope === 'primary') { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Attachment imports'), exact: true }).click() }
    const imports = scope === 'primary' ? shell().getByRole('complementary', { name: t('Attachment imports'), exact: true }) : owner().getByLabel(t('Attachment imports'), { exact: true })
    await imports.getByRole('button', { name: t(scope === 'primary' ? 'Retry attachment import' : 'Retry'), exact: true }).click()
    await expect.poll(async () => markdownResources('writing.md', await snapshot()).length).toBe(1)
    if (scope === 'primary') await imports.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    await pixels(images().first().locator('img')); expect(server.requests.length).toBe(count)
    const localized = await snapshot(); expect(localized).toContain('[shared]: ' + href + ' "Shared caption"')
    await text().press('Control+z'); await expect.poll(snapshot).toBe(baseline)
    await text().press('Control+Shift+z'); await expect.poll(snapshot).toBe(localized)
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(original)
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await details(1); await expect(form().getByRole('textbox', { name: t('Image URL'), exact: true })).toHaveValue(href)
    await expect(form().getByRole('button', { name: t('Download image'), exact: true })).toBeInViewport()
    await page.screenshot({ path: join(evidence, '03-remote-image-narrow-chinese.png') })
    await download(); await apply()
    await expect.poll(async () => markdownResources('writing.md', await snapshot()).length).toBe(2)
    expect(await readFile(join(root, assetPath))).toEqual(server.bytes)
    server.available(false); const offlineCount = server.requests.length
    const savedDraft = await snapshot(); await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await expect.poll(snapshot).toBe(savedDraft); await pixels(images().first().locator('img')); await pixels(images().nth(1).locator('img'))
    if (scope === 'private') {
      expect(await readFile(path, 'utf8')).toBe(original)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
    }
    await expect.poll(async () => markdownResources('writing.md', await readFile(path, 'utf8')).length).toBe(2)
    const saved = await readFile(path, 'utf8'); expect(saved).toContain('Retained tail.'); expect(saved).toContain('| **Keep** |')
    await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Export document'), exact: true }).click()
    const exporting = page.getByRole('dialog', { name: t('Export document'), exact: true })
    await exporting.getByLabel(t('Export format'), { exact: true }).selectOption('html')
    await expect(exporting.locator('td [data-document-inline-image] img')).toHaveCount(1)
    await pixels(exporting.locator('td [data-document-inline-image] img'))
    const archive = join(evidence, 'offline-html.zip')
    await (await app!.browserWindow(page)).evaluate((win, file) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(file)) }, archive)
    await exporting.getByRole('button', { name: t('Download package'), exact: true }).click()
    await expect.poll(() => readFile(archive).then(bytes => bytes.length, () => 0)).toBeGreaterThan(100)
    const files = readDocumentArchive(await readFile(archive)), exported = join(evidence, 'offline-html')
    expect(Object.values(files).some(bytes => Buffer.from(bytes).equals(server.bytes))).toBe(true)
    for (const [name, bytes] of Object.entries(files)) { await mkdir(dirname(join(exported, name)), { recursive: true }); await writeFile(join(exported, name), bytes) }
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(exported, 'document.html'))
    const consumer = await opened; expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await pixels(consumer.locator('img').first()); await pixels(consumer.locator('img').nth(1))
    await consumer.screenshot({ path: join(evidence, '04-independent-offline-html.png') }); await consumer.close()
    expect(server.requests.length).toBe(offlineCount); expect(browserRequests).toEqual([]); expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document.md'), saved)
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, assetPath, baseline, localized, savedDraft, phases, requests: server.requests, browserRequests, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await interrupt('cleanup'); await server.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, browserRequests }))
  }
})
