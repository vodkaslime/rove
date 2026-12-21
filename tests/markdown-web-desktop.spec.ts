import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, chmod } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { markdownWebCards } from '../packages/editor/src/shared/markdown-web.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global { interface Window { markdownCommentStorage?: typeof Storage.prototype.setItem } }

const provider = `return { inject: ['web', 'fs', 'workspace', 'timer'], apply(ctx) {
  const events = []; let tail = Promise.resolve();
  const log = event => { events.push(event); return tail = tail.then(async () => ctx.fs.writeText(await ctx.fs.resolve(ctx.workspace.rootDir + '/web-events.json'), JSON.stringify(events))); };
  ctx.web.registerFetchProvider({ id: 'document-web-fixture', available: () => true, async fetch(request, signal) {
    await log({ kind: 'start', url: request.url });
    const abort = () => { void log({ kind: 'abort', url: request.url }); };
    signal.addEventListener('abort', abort, { once: true });
    try {
      if (request.url.includes('slow')) await new Promise(resolve => ctx.setTimeout(resolve, 2500));
      return { url: request.url, statusCode: request.url.includes('fail') ? 503 : 200, truncated: false,
        body: { kind: 'html', content: '<title>Saved &amp; useful</title><meta name="description" content="A page about fast local tools."><meta property="og:site_name" content="Example docs">' } };
    } finally { signal.removeEventListener('abort', abort); await log({ kind: 'finish', url: request.url }); }
  } });
} }`

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown web cards author portable HTML, use original metadata and player owners and retain exact local files', async () => {
  test.skip(process.platform !== 'linux' || process.getuid?.() === 0, 'Uses actual filesystem permissions')
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-web-')), evidence = test.info().outputPath('evidence')
  await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'docs'))
  const path = join(root, 'docs/writing.md'), original = '\ufeff# Web references\r\n\nhttps://example.test/article\r\n\nhttps://vimeo.com/12345\n\nhttps://example.test/fail\r\n\nhttps://example.test/slow\n\nTail stays unchanged.\n'
  await writeFile(path, original)
  const patch = join(root, 'web.patch.json'), modulePath = join(root, '.rove/modules/web-fixture')
  await mkdir(modulePath, { recursive: true })
  await writeFile(patch, JSON.stringify([{ id: 'web', config: { fetchProvider: 'document-web-fixture' } }]))
  await writeFile(join(modulePath, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'web-fixture', version: '1.0.0', description: 'Deterministic web provider through original Cordis', entry: 'index.js', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(modulePath, 'index.js'), provider); await writeFile(join(modulePath, 'client.js'), 'return { apply() {} }')

  let profile = join(root, '.profile-a'), app: ElectronApplication | undefined, page!: Page, succeeded = false, chinese = false
  let players = 0
  const errors: string[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => editor().locator('.cm-content')
  const action = async (name: keyof typeof en) => { await editor().getByLabel(t('Editor actions'), { exact: true }).click(); await editor().getByRole('button', { name: t(name), exact: true }).click() }
  const close = async () => {}
  const stop = async () => { await app!.close(); app = undefined }
  const launch = async (fresh = false) => {
    await mkdir(profile, { recursive: true }); const settings = join(profile, 'settings.json')
    if (fresh) await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    Object.assign(env, { ROVE_CONFIG_PATCH: patch })
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await app.context().route('https://player.vimeo.com/video/**', async route => {
      players++
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Independent player fixture</p><script>addEventListener("message", e => { if(e.data?.method === "ping") parent.postMessage({ event: "ready" }, "*") })</script>' })
    })
    await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'web-fixture'); const providerEnable = page.getByRole('button', { name: 'Enable', exact: true }); if (await providerEnable.isVisible()) await providerEnable.click()
    await selectModule(page, 'Text editor'); const enable = page.getByRole('button', { name: 'Enable', exact: true })
    if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (fresh) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'docs/writing.md')
    }
    await expect(content()).toBeVisible()
  }
  const select = async (text: string) => {
    await close(); await content().press('Control+Home'); await content().press('Control+f')
    const find = editor().getByRole('textbox', { name: t('Find'), exact: true })
    await find.fill(''); await find.pressSequentially(text); await find.press('Enter')
    await expect(editor().locator('.cm-searchMatch-selected')).toHaveText(text)
    await find.press('Escape')
  }
  const dialog = () => page.getByRole('dialog', { name: t('Link card'), exact: true })
  const cards = () => editor().locator('[data-markdown-web-card]')
  const events = async (): Promise<Array<{ kind: string; url: string }>> => { try { return JSON.parse(await readFile(join(root, 'web-events.json'), 'utf8')) } catch { return [] } }
  const convert = async (url: string) => { await select(url); await action('Insert or edit web card'); await expect(dialog()).toBeVisible() }
  const apply = async () => { await dialog().getByRole('button', { name: t('Apply link card'), exact: true }).click(); await expect(dialog()).toHaveCount(0) }
  try {
    await launch(true); expect(await events()).toEqual([]); expect(players).toBe(0)
    await convert('https://example.test/article')
    await expect(dialog().getByLabel('Web address', { exact: true })).toHaveValue('https://example.test/article')
    await dialog().getByRole('button', { name: 'Fetch page details', exact: true }).click()
    await expect(dialog().getByLabel('Link title', { exact: true })).toHaveValue('Saved & useful')
    await apply(); await expect(cards()).toHaveCount(1)
    await expect(cards().first()).toContainText('A page about fast local tools.')
    await expect.poll(async () => markdownWebCards(await disk()).length).toBe(1)
    const created = await disk(); expect(created.startsWith('\ufeff# Web references\r\n\n')).toBe(true); expect(created.endsWith('Tail stays unchanged.\n')).toBe(true)
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(created)
    await cards().first().getByRole('button', { name: 'Edit link card', exact: true }).click()
    await dialog().getByLabel('Link title', { exact: true }).fill('My saved web reference'); await apply()
    await expect.poll(async () => markdownWebCards(await disk())[0]!.details.title).toBe('My saved web reference')
    const edited = await disk(), beforeRestartEvents = await events()
    await stop(); await writeFile(join(root, 'web-events.json'), '[]'); await launch(); await expect(cards().first()).toContainText('My saved web reference')
    expect(await disk()).toBe(edited); expect(await events()).toEqual([]); expect(players).toBe(0)
    await convert('https://example.test/fail'); await dialog().getByRole('button', { name: 'Fetch page details', exact: true }).click()
    await expect(dialog()).toContainText('Page details could not be loaded. You can enter them yourself.')
    await dialog().getByLabel('Link title', { exact: true }).fill('Offline bookmark'); await dialog().getByLabel('Link description', { exact: true }).fill('Details I wrote without a network.'); await apply()
    await expect.poll(async () => markdownWebCards(await disk()).length).toBe(2)
    await convert('https://example.test/slow'); await dialog().getByRole('button', { name: 'Fetch page details', exact: true }).click()
    await expect.poll(async () => (await events()).some(event => event.kind === 'start' && event.url.endsWith('/slow'))).toBe(true)
    await dialog().getByRole('button', { name: 'Close link card', exact: true }).click()
    await expect.poll(async () => (await events()).some(event => event.kind === 'abort' && event.url.endsWith('/slow'))).toBe(true)
    expect(markdownWebCards(await disk()).length).toBe(2)
    await convert('https://vimeo.com/12345'); await dialog().getByLabel('Link title', { exact: true }).fill('A supported player')
    await dialog().getByLabel('Link presentation', { exact: true }).selectOption('embed'); await apply()
    await expect.poll(async () => markdownWebCards(await disk()).length).toBe(3)
    const player = () => editor().locator('[data-markdown-web-card=embed]')
    expect(players).toBe(0); await expect(player().locator('iframe')).toHaveCount(0)
    await player().getByRole('button', { name: 'Load embedded content', exact: true }).click()
    await expect(player().locator('iframe')).toBeVisible(); await expect(player().getByRole('status')).toHaveCount(0)
    expect(players).toBe(1)
    await page.screenshot({ path: join(evidence, '01-live-markdown-web-cards.png') })
    await player().getByRole('button', { name: 'Unload embedded content', exact: true }).click(); await expect(player().locator('iframe')).toHaveCount(0)
    const saved = await disk()
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('reading')
    await expect(cards().getByRole('button', { name: 'Edit link card', exact: true })).toHaveCount(0)
    await player().getByRole('button', { name: 'Load embedded content', exact: true }).click()
    await expect(player().locator('iframe')).toBeVisible(); await expect(player().getByRole('status')).toHaveCount(0)
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('source'); await expect(editor().locator('iframe')).toHaveCount(0)
    await expect(cards()).toHaveCount(0); expect(await disk()).toBe(saved)
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('live'); await content().press('Control+Home'); await expect(cards()).toHaveCount(3)
    // A modal retains its original source version instead of overwriting outside changes.
    await cards().first().getByRole('button', { name: 'Edit link card', exact: true }).click()
    await dialog().getByLabel('Link title', { exact: true }).fill('Must not overwrite outside content')
    await writeFile(path, saved.replace('Tail stays unchanged.', 'Tail changed outside.'))
    await expect(content()).toContainText('Tail changed outside.')
    await dialog().getByRole('button', { name: 'Apply link card', exact: true }).click()
    await expect(dialog().getByRole('alert')).toBeVisible(); expect(await disk()).not.toContain('Must not overwrite')
    await dialog().getByRole('button', { name: 'Close link card', exact: true }).click()
    await action('Export document')
    const exporting = page.getByRole('dialog', { name: 'Export document', exact: true })
    await exporting.getByLabel('Export format', { exact: true }).selectOption('html')
    await expect(exporting.getByRole('region', { name: 'Export preview', exact: true })).toContainText('My saved web reference')
    const archive = join(evidence, 'web-cards.zip')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => {
      win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path))
    }, archive))
    await exporting.getByRole('button', { name: 'Download package', exact: true }).click()
    await expect.poll(async () => { try { return (await readFile(archive)).length } catch { return 0 } }).toBeGreaterThan(100)
    const entries = readDocumentArchive(new Uint8Array(await readFile(archive))), html = Buffer.from(entries['document.html']!).toString()
    expect(Buffer.from(entries['files/docs/writing.md']!).toString()).toBe(await disk())
    expect(html).toContain('My saved web reference'); expect(html).not.toContain('<iframe')
    const reading = join(evidence, 'reading.html'); await writeFile(reading, html)
    const opening = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, reading)
    const consumer = await opening; expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await expect(consumer.getByRole('link', { name: 'My saved web reference', exact: true })).toHaveAttribute('href', 'https://example.test/article')
    await expect(consumer.locator('body')).toContainText('Details I wrote without a network.'); await expect(consumer.locator('iframe')).toHaveCount(0)
    await consumer.screenshot({ path: join(evidence, '02-independent-reading-copy.png') }); await consumer.close()
    await app!.browserWindow(page).then(window => window.evaluate(win => win.focus()))
    await exporting.getByRole('button', { name: 'Close document panel', exact: true }).click()
    const settings = join(profile, 'settings.json'), prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 900) }))
    await cards().first().scrollIntoViewIfNeeded(); await expect(cards().first()).toContainText('My saved web reference')
    await expect.poll(() => cards().first().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-chinese-light-web-cards.png') })
    await cards().first().getByRole('button', { name: t('Edit link card'), exact: true }).click()
    await expect(dialog()).toBeVisible(); await expect(dialog().getByLabel(t('Link site name'), { exact: true })).toBeVisible()
    await page.screenshot({ path: join(evidence, '04-chinese-light-card-dialog.png') })
    await dialog().getByRole('button', { name: t('Close link card'), exact: true }).click()
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, players, beforeRestartEvents, events: await events(), source: await disk(), cards: markdownWebCards(await disk()) }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}); await writeFile(join(evidence, 'failure.md'), await disk()).catch(() => {}); await writeFile(join(evidence, 'failure-events.json'), JSON.stringify(await events())).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
